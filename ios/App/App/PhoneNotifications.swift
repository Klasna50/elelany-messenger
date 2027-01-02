import Capacitor
import UIKit
import UserNotifications

/// Notifications for messages, reactions and calls. netlify/functions/push sends them,
/// src/phoneNotifications.ts is the page's side of this.
///
/// There is only one for as long as the app runs, because a tap or a button on a
/// notification can start the app before there is any page.
@objc(PhoneNotifications)
final class PhoneNotifications: CAPInstancePlugin, CAPBridgedPlugin {
    static let shared = PhoneNotifications()

    let identifier = "PhoneNotifications"
    let jsName = "PhoneNotifications"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "start", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stop", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setScreen", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setUnread", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openSettings", returnType: CAPPluginReturnPromise)
    ]

    private enum Button {
        static let accept = "accept"
        static let decline = "decline"
    }

    /// For the Decline button, which has to work without the page.
    private enum Saved {
        static let server = "notifications-server"
        static let serverKey = "notifications-server-key"
        static let phone = "notifications-phone"
    }

    private let center = UNUserNotificationCenter.current()
    private var startCalls: [CAPPluginCall] = []
    private var waitingTap: [String: Any]?

    // What the page shows. The rest of the app is on screen only while it is active.
    private var openChat = ""
    private var showsChatList = false
    private var showsCalls = false

    /// To be called while the app starts, or the tap that started it is lost.
    func listen() {
        center.delegate = self
        center.setNotificationCategories([
            UNNotificationCategory(
                identifier: "call",
                actions: [
                    UNNotificationAction(
                        identifier: Button.accept, title: "Accept", options: .foreground,
                        icon: UNNotificationActionIcon(systemImageName: "phone.fill")),
                    UNNotificationAction(
                        identifier: Button.decline, title: "Decline", options: .destructive,
                        icon: UNNotificationActionIcon(systemImageName: "phone.down.fill"))
                ],
                intentIdentifiers: [])
        ])
        NotificationCenter.default.addObserver(
            self, selector: #selector(cameToFront), name: UIApplication.didBecomeActiveNotification, object: nil)
    }

    override func load() {
        guard let tap = waitingTap else { return }
        waitingTap = nil
        notifyListeners("tapped", data: tap, retainUntilConsumed: true)
    }

    // MARK: - Called by the page

    /// Asks for permission the first time. Answers whether notifications are allowed,
    /// and with this phone's address, if Apple gives one.
    @objc func start(_ call: CAPPluginCall) {
        UserDefaults.standard.set(call.getString("server"), forKey: Saved.server)
        UserDefaults.standard.set(call.getString("serverKey"), forKey: Saved.serverKey)
        center.requestAuthorization(options: [.alert, .badge, .sound]) { allowed, _ in
            DispatchQueue.main.async {
                guard allowed else { return call.resolve(["allowed": false]) }
                self.startCalls.append(call)
                UIApplication.shared.registerForRemoteNotifications()
            }
        }
    }

    /// Nobody is signed in any more.
    @objc func stop(_ call: CAPPluginCall) {
        UserDefaults.standard.removeObject(forKey: Saved.phone)
        center.removeAllDeliveredNotifications()
        center.setBadgeCount(0)
        DispatchQueue.main.async {
            UIApplication.shared.unregisterForRemoteNotifications()
            call.resolve()
        }
    }

    @objc func setScreen(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.openChat = call.getString("chat") ?? ""
            self.showsChatList = call.getBool("chatList") ?? false
            self.showsCalls = call.getBool("calls") ?? false
            self.removeWhatIsOnScreen()
            call.resolve()
        }
    }

    /// What has been read somewhere else needs no notification any more. Newer ones
    /// than the page knows about stay.
    @objc func setUnread(_ call: CAPPluginCall) {
        let chats = Set(call.getArray("chats", String.self) ?? [])
        let asOf = Date(timeIntervalSince1970: (call.getDouble("asOf") ?? 0) / 1000)
        center.setBadgeCount(call.getInt("count") ?? 0)
        remove { news, arrived in news.kind == "message" && !chats.contains(news.chat) && arrived < asOf }
        call.resolve()
    }

    @objc func openSettings(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            if let page = URL(string: UIApplication.openNotificationSettingsURLString) {
                UIApplication.shared.open(page)
            }
            call.resolve()
        }
    }

    // MARK: - Called by the app delegate

    func registered(as address: Data) {
        let phone = address.map { String(format: "%02x", $0) }.joined()
        UserDefaults.standard.set(phone, forKey: Saved.phone)
        answerStart(["allowed": true, "phone": phone])
    }

    func registrationFailed(_ error: Error) {
        CAPLog.print("Apple gives no address for notifications: \(error.localizedDescription)")
        answerStart(["allowed": true])
    }

    /// A message has arrived, or something was read, answered or declined on another device.
    /// Apple wakes the app for a moment, unless it was swiped away.
    func woken(by userInfo: [AnyHashable: Any], then done: @escaping () -> Void) {
        let news = News(userInfo)
        if news.kind == "message" {
            // Gives the sender the second tick, see supabase/message-ticks.sql.
            return tellServer("message_arrived", ["target_message_id": news.message], then: done)
        }
        if news.kind == "read" {
            remove { shown, _ in shown.isAbout(chat: news.chat) }
            notifyListeners("arrived", data: news.forPage)
        } else {
            remove { shown, _ in !news.call.isEmpty && shown.call == news.call }
        }
        // Taking notifications away goes on in the background for a moment.
        DispatchQueue.main.asyncAfter(deadline: .now() + 1, execute: done)
    }

    // MARK: -

    private func answerStart(_ answer: [String: Any]) {
        startCalls.forEach { $0.resolve(answer) }
        startCalls = []
    }

    @objc private func cameToFront() {
        removeWhatIsOnScreen()
    }

    private func removeWhatIsOnScreen() {
        guard UIApplication.shared.applicationState == .active else { return }
        let (chat, showsCalls) = (openChat, self.showsCalls)
        remove { news, _ in
            switch news.kind {
            case "message", "reaction": return news.isAbout(chat: chat)
            case "missed-call": return showsCalls
            default: return true // while the app is open, it rings by itself
            }
        }
    }

    private func remove(where isOver: @escaping (News, Date) -> Bool) {
        center.getDeliveredNotifications { shown in
            let over = shown.filter { isOver(News($0.request.content.userInfo), $0.date) }
            self.center.removeDeliveredNotifications(withIdentifiers: over.map(\.request.identifier))
        }
    }

    private func decline(_ call: String, then done: @escaping () -> Void) {
        tellServer("decline_call", ["target_call_id": call]) { self.silence(call, then: done) }
    }

    /// Calls a function of the database without the page. This phone's address says whose
    /// phone it is.
    private func tellServer(_ function: String, _ about: [String: String], then done: @escaping () -> Void) {
        let saved = UserDefaults.standard
        guard let server = saved.string(forKey: Saved.server),
              let key = saved.string(forKey: Saved.serverKey),
              let phone = saved.string(forKey: Saved.phone),
              let address = URL(string: "\(server)/rest/v1/rpc/\(function)")
        else { return done() }

        var request = URLRequest(url: address, timeoutInterval: 20)
        request.httpMethod = "POST"
        request.setValue(key, forHTTPHeaderField: "apikey")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try? JSONEncoder().encode(about.merging(["device_token": phone]) { $1 })
        URLSession.shared.dataTask(with: request) { _, _, error in
            if let error { CAPLog.print("The server could not be told (\(function)): \(error.localizedDescription)") }
            DispatchQueue.main.async(execute: done)
        }.resume()
    }

    /// The server rings again and again. One more may have been on its way already.
    private func silence(_ call: String, looks: Int = 5, then done: @escaping () -> Void) {
        remove { shown, _ in shown.call == call }
        guard looks > 1 else { return done() }
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) { self.silence(call, looks: looks - 1, then: done) }
    }
}

extension PhoneNotifications: UNUserNotificationCenterDelegate {
    /// A notification arrives while the app is open.
    func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        willPresent notification: UNNotification,
        withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void
    ) {
        let news = News(notification.request.content.userInfo)
        DispatchQueue.main.async {
            self.notifyListeners("arrived", data: news.forPage)
            switch news.kind {
            case "message", "reaction":
                completionHandler(self.showsChatList || news.isAbout(chat: self.openChat) ? [] : [.banner, .list, .sound])
            case "missed-call":
                completionHandler(self.showsCalls ? [] : .list)
            default:
                completionHandler([]) // the app rings by itself
            }
        }
    }

    /// Somebody tapped a notification or one of its buttons.
    func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        didReceive response: UNNotificationResponse,
        withCompletionHandler completionHandler: @escaping () -> Void
    ) {
        let news = News(response.notification.request.content.userInfo)
        if response.actionIdentifier == Button.decline {
            return decline(news.call, then: completionHandler)
        }
        DispatchQueue.main.async {
            var tap = news.forPage
            tap["accept"] = response.actionIdentifier == Button.accept
            if self.bridge == nil {
                self.waitingTap = tap
            } else {
                self.notifyListeners("tapped", data: tap, retainUntilConsumed: true)
            }
            completionHandler()
        }
    }
}

/// What comes along with a notification, see netlify/functions/push/notification.mjs.
private struct News {
    let kind: String
    let chat: String
    let message: String
    let call: String

    init(_ userInfo: [AnyHashable: Any]) {
        kind = userInfo["kind"] as? String ?? ""
        chat = userInfo["chat"] as? String ?? ""
        message = userInfo["message"] as? String ?? ""
        call = userInfo["call"] as? String ?? ""
    }

    func isAbout(chat: String) -> Bool {
        call.isEmpty && !chat.isEmpty && chat == self.chat
    }

    var forPage: [String: Any] {
        ["kind": kind, "chat": chat, "message": message, "call": call]
    }
}
