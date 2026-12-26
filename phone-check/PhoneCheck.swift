import UserNotifications
import XCTest

/// Temporary: notifications on a simulated iPhone, with made-up chats and made-up news.
final class PhoneCheck: XCTestCase {
    var app = XCUIApplication(bundleIdentifier: "com.elelany.messenger")
    let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")
    var size = CGSize.zero

    let mira = "00000000-0000-4000-8000-000000000101", trip = "00000000-0000-4000-8000-000000000102"
    let lena = "00000000-0000-4000-8000-000000000120", tom = "00000000-0000-4000-8000-000000000121"
    let theCall = "00000000-0000-4000-8000-000000007001"

    override func setUp() {
        continueAfterFailure = true
        size = XCUIScreen.main.screenshot().image.size
    }

    func say(_ text: String) { print("STEP \(Date()) \(text)") }
    func check(_ what: String, _ holds: Bool) { say("\(holds ? "ok  " : "FAIL") \(what)") }

    func shot(_ name: String, wide: CGFloat = 300) {
        let image = XCUIScreen.main.screenshot().image
        let small = CGSize(width: wide, height: wide * image.size.height / image.size.width)
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        let jpeg = UIGraphicsImageRenderer(size: small, format: format).jpegData(withCompressionQuality: wide > 400 ? 0.8 : 0.55) { _ in
            image.draw(in: CGRect(origin: .zero, size: small))
        }
        try? jpeg.write(to: URL(fileURLWithPath: "/tmp/shots/\(name).jpg"))
        say("picture \(name)")
    }

    /// The middle of the orange Send button, which tells how high the message box is.
    func sendButton() -> CGFloat? {
        guard let image = XCUIScreen.main.screenshot().image.cgImage else { return nil }
        let height = Int(size.height)
        var pixels = [UInt8](repeating: 0, count: height * 4)
        let context = CGContext(data: &pixels, width: 1, height: height, bitsPerComponent: 8, bytesPerRow: 4,
                                space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)
        context?.draw(image, in: CGRect(x: 25 - size.width, y: 0, width: size.width, height: size.height))
        let isOrange = { (y: Int) in pixels[y * 4] > 230 && (150...210).contains(pixels[y * 4 + 1]) && (80...150).contains(pixels[y * 4 + 2]) }
        var y = height - 1
        while y > 0 {
            guard isOrange(y) else { y -= 1; continue }
            let last = y
            while y > 0, isOrange(y) || isOrange(max(0, y - 1)) || isOrange(max(0, y - 2)) { y -= 1 }
            if (38...60).contains(last - y) { return CGFloat(last + y) / 2 }
        }
        return nil
    }

    /// Below zero counts from the right or the bottom edge.
    func at(_ x: CGFloat, _ y: CGFloat) -> XCUICoordinate {
        app.coordinate(withNormalizedOffset: .zero)
            .withOffset(CGVector(dx: x < 0 ? size.width + x : x, dy: y < 0 ? size.height + y : y))
    }

    func write(_ text: String) {
        at(180, (sendButton() ?? 811) - 50).tap()
        sleep(2)
        app.typeText(text)
        sleep(1)
        at(-30, sendButton() ?? 510).tap()
    }

    // MARK: - News

    static var asked = 0

    /// Hands the news to the helper on the Mac, which sends it to this phone.
    func push(_ news: [String: Any], unread: Int = 1) {
        Self.asked += 1
        let file = "/tmp/asks/\(Int(Date().timeIntervalSince1970))-\(Self.asked).json"
        let data = try? JSONSerialization.data(withJSONObject: ["news": news, "unread": unread])
        try? data?.write(to: URL(fileURLWithPath: file), options: .atomic)
        for _ in 0..<100 where !FileManager.default.fileExists(atPath: "\(file).done") { usleep(100_000) }
        say("sent \(news["kind"] ?? "") \((try? String(contentsOfFile: "\(file).done", encoding: .utf8)) ?? "NOTHING")")
    }

    func message(_ chat: String, _ name: String, _ text: String, group: String? = nil, id: Int = 5001) -> [String: Any] {
        var news: [String: Any] = ["kind": "message", "chat": chat, "message": "00000000-0000-4000-8000-00000000\(id)", "from": ["id": "x", "name": name], "text": text, "html": text]
        news["group"] = group
        return news
    }

    func call(_ kind: String) -> [String: Any] {
        ["kind": kind, "chat": mira, "call": theCall, "video": false, "from": ["id": "x", "name": "Mira"]]
    }

    var requests: [String] {
        ((try? String(contentsOfFile: "/tmp/asks/requests.log", encoding: .utf8)) ?? "").split(separator: "\n").map(String.init)
    }

    /// A closed app first has to start in the background for this, which takes its time here.
    func toldServer(_ what: String, _ count: Int) {
        let began = Date()
        while requests.count < count, Date().timeIntervalSince(began) < 45 { usleep(300_000) }
        check("\(what), \(Int(Date().timeIntervalSince(began))) s, \(requests.count) of \(count): \(requests.last ?? "")", requests.count == count)
    }

    // MARK: - What the phone shows

    var banner: XCUIElement { springboard.descendants(matching: .any).matching(identifier: "NotificationShortLookView").firstMatch }

    /// This phone is slow: a banner takes up to ten seconds.
    func bannerShows(_ seconds: TimeInterval = 25) -> Bool { banner.waitForExistence(timeout: seconds) }

    func waitUntilGone() {
        for _ in 0..<40 where banner.exists { usleep(300_000) }
        sleep(1)
    }

    func openCentre() {
        springboard.coordinate(withNormalizedOffset: CGVector(dx: 0.3, dy: 0.001))
            .press(forDuration: 0.05, thenDragTo: springboard.coordinate(withNormalizedOffset: CGVector(dx: 0.3, dy: 0.85)))
        sleep(2)
    }

    /// How many notifications the notification centre lists.
    var listed: Int {
        springboard.descendants(matching: .any).matching(identifier: "NotificationShortLookView").count
    }

    /// The phone puts notifications of its own there too.
    var ringsListed: Int {
        springboard.descendants(matching: .any).matching(identifier: "NotificationShortLookView")
            .matching(NSPredicate(format: "label CONTAINS 'Incoming voice call'")).count
    }

    func home() { XCUIDevice.shared.press(.home); sleep(2) }

    /// The first tap after a pause can get lost here.
    func openChat(_ y: CGFloat) {
        for _ in 0..<4 where sendButton() == nil { at(180, y).tap(); sleep(3) }
        check("the chat is open", sendButton() != nil)
    }

    func tapBanner(_ what: String, picture: String) {
        let came = bannerShows()
        if came { shot(picture, wide: 603); if banner.exists { banner.tap() } }
        check(what, came)
        sleep(5)
    }

    func pressOnBanner(_ button: String, picture: String) {
        guard bannerShows() else { return check("\(picture): the call shows", false) }
        shot("\(picture)-ring", wide: 603)
        banner.press(forDuration: 1.3)
        let wanted = springboard.buttons[button].firstMatch
        check("\(picture): has the button \(button)", wanted.waitForExistence(timeout: 5))
        shot("\(picture)-buttons", wide: 603)
        if wanted.exists { wanted.tap() }
    }

    // MARK: -

    /// Does a notification that replaces itself ring again? This test sends them itself, because the
    /// simulator's own way of sending knows no names for them.
    func test0Ring() {
        let center = UNUserNotificationCenter.current()
        let asked = expectation(description: "asked")
        center.requestAuthorization(options: [.alert, .sound]) { allowed, _ in self.say("allowed: \(allowed)"); asked.fulfill() }
        let question = springboard.alerts.firstMatch
        if question.waitForExistence(timeout: 30) { question.buttons["Allow"].tap() }
        wait(for: [asked], timeout: 30)
        let sounds = NSHomeDirectory() + "/Library/Sounds"
        try? FileManager.default.createDirectory(atPath: sounds, withIntermediateDirectories: true)
        try? FileManager.default.copyItem(atPath: ProcessInfo.processInfo.environment["RING"] ?? "/tmp/ring.wav", toPath: sounds + "/ring.wav")
        say("has the ring: \(FileManager.default.fileExists(atPath: sounds + "/ring.wav"))")
        home()
        let send = { (words: String, rings: Bool) in
            let content = UNMutableNotificationContent()
            content.title = "Mira"
            content.body = words
            if rings { content.sound = UNNotificationSound(named: UNNotificationSoundName("ring.wav")) }
            center.add(UNNotificationRequest(identifier: "call-1", content: content, trigger: nil)) { trouble in self.say("SENT \(words) \(trouble?.localizedDescription ?? "")") }
        }
        let watch = { (seconds: TimeInterval) in
            let until = Date().addingTimeInterval(seconds)
            var was: Bool?
            while Date() < until {
                let there = self.banner.exists
                if there != was { self.say("banner \(there ? "there" : "gone")"); was = there }
                usleep(200_000)
            }
        }
        for round in 1...3 { send("Incoming call \(round)", true); watch(9.3) }
        // Over in the middle of a ring: first replaced by a silent one, then taken away.
        send("Incoming call 4", true); watch(2); send("Missed call", false); watch(12)
        send("Incoming call 5", true); watch(2)
        center.removeDeliveredNotifications(withIdentifiers: ["call-1"]); say("SENT taken away"); watch(10)
        let lock = NSSelectorFromString("pressLockButton")
        XCUIDevice.shared.perform(lock)
        sleep(3)
        say("LOCKED")
        send("Incoming call 6", true); sleep(9); send("Incoming call 7", true); sleep(3)
        shot("0-01-locked", wide: 603)
        send("Missed call 8", false); sleep(10)
        shot("0-02-locked-missed", wide: 603)
    }

    func test1Question() {
        app.launch()
        let question = springboard.alerts.firstMatch
        check("asks whether notifications are allowed", question.waitForExistence(timeout: 60))
        shot("1-01-question", wide: 603)
        question.buttons["Allow"].tap()
        sleep(3)
        shot("1-02-allowed")
        // A second start must not ask again.
        app.terminate()
        app.launch()
        check("asks only once", !question.waitForExistence(timeout: 14))
        // The settings of the app.
        at(-86, -53).tap()
        sleep(2)
        shot("1-03-settings")
        for _ in 0..<7 { at(26, 740).press(forDuration: 0.05, thenDragTo: at(26, 180)) }
        sleep(2)
        shot("1-04-settings-end", wide: 603)
    }

    func test2InFront() {
        app.launch()
        sleep(12)
        push(message(lena, "Lena", "Are we still on for dinner tonight? 🍝"))
        check("list in front: no banner", !bannerShows(12))
        shot("2-01-list")
        push(["kind": "read", "chat": trip], unread: 2) // the log tells whether the app hears it
        openChat(593) // Mira
        push(message(mira, "Mira", "Have a look at this 🙂", id: 5002))
        check("same chat in front: no banner", !bannerShows(12))
        shot("2-02-same-chat")
        push(message(lena, "Lena", "Are we still on for dinner tonight? 🍝", id: 5003))
        tapBanner("other chat in front: banner", picture: "2-03-other-chat")
        shot("2-04-tapped")
    }

    func test3Behind() {
        app.launch()
        sleep(12)
        home()
        push(message(mira, "Mira", "Have a look at this 🙂", id: 5010))
        tapBanner("banner on the home screen", picture: "3-01-message")
        shot("3-02-chat")
        home()
        push(["kind": "reaction", "chat": tom, "message": "00000000-0000-4000-8000-000000001089", "emoji": "❤️", "from": ["id": "x", "name": "Tom"], "text": "Older message 177", "html": "Older message 177"])
        tapBanner("banner for a reaction", picture: "3-03-reaction")
        shot("3-04-at-the-message")
        home()
        push(call("missed-call"))
        tapBanner("banner for a missed call", picture: "3-05-missed")
        shot("3-06-calls-page")
    }

    func test4Centre() {
        app.launch()
        sleep(12)
        home()
        push(message(trip, "Jonas", "I booked the cabin for Saturday.", group: "Weekend trip", id: 5020), unread: 1)
        push(message(lena, "Lena", "Are we still on for dinner tonight? 🍝", id: 5021), unread: 2)
        push(message(lena, "Lena", "I found a nice place.", id: 5022), unread: 3)
        check("banners", bannerShows())
        sleep(8)
        waitUntilGone()
        shot("4-01-number-on-the-icon")
        openCentre()
        say("listed: \(listed)")
        shot("4-02-centre", wide: 603)
        let before = listed, began = Date()
        push(["kind": "read", "chat": trip], unread: 2)
        while listed == before, Date().timeIntervalSince(began) < 45 { sleep(1) }
        check("what was read elsewhere is gone, \(Int(Date().timeIntervalSince(began))) s, \(before) then \(listed)", listed < before)
        shot("4-03-read-elsewhere")
        home()
        shot("4-04-number-after")
        // Reading here.
        app.activate()
        sleep(3)
        openChat(508) // Lena
        sleep(2)
        shot("4-05-lena")
        home()
        openCentre()
        say("listed after reading here: \(listed)")
        shot("4-06-centre-after")
        home()
    }

    func test5Closed() {
        app.launch()
        sleep(12)
        app.terminate()
        sleep(1)
        push(message(mira, "Mira", "Have a look at this 🙂", id: 5030))
        tapBanner("banner while the app is closed", picture: "5-00-closed")
        shot("5-01-starting")
        sleep(10)
        shot("5-02-chat")
    }

    func test6Decline() {
        app.launch()
        sleep(12)
        home()
        let before = requests.count
        push(call("incoming-call"))
        pressOnBanner("Decline", picture: "6-01-behind")
        toldServer("declined", before + 1)
        shot("6-02-after")
        sleep(8) // the helper has sent one more ring meanwhile
        openCentre()
        say("listed: \(listed), \(springboard.descendants(matching: .any).matching(identifier: "NotificationShortLookView").firstMatch.label)")
        check("no ring is left: \(ringsListed)", ringsListed == 0)
        shot("6-02-centre-after")
        home()
        app.terminate()
        waitUntilGone()
        push(call("incoming-call"))
        pressOnBanner("Decline", picture: "6-03-closed")
        toldServer("declined while closed", before + 2)
        check("the app stays away", app.state != .runningForeground)
        sleep(8)
        openCentre()
        check("no ring is left here either: \(ringsListed)", ringsListed == 0)
        shot("6-04-centre-after")
    }

    func test7Accept() {
        app.launch()
        sleep(12)
        openChat(593) // Mira
        write("Call me now")
        sleep(3)
        shot("7-01-rings-in-the-app")
        push(call("incoming-call"))
        check("rings in the app: no banner", !bannerShows(12))
        home()
        push(call("incoming-call"))
        pressOnBanner("Accept", picture: "7-02")
        sleep(5)
        shot("7-03-accepted")
        sleep(4)
        shot("7-04-in-call")
    }

    func test8AcceptClosed() {
        app.launch()
        sleep(12)
        openChat(593) // Mira
        write("Ring at the next start")
        sleep(3)
        app.terminate()
        sleep(1)
        push(call("incoming-call"))
        pressOnBanner("Accept", picture: "8-01")
        sleep(5)
        shot("8-02-starting")
        sleep(9)
        shot("8-03-in-call")
    }

    func test9Locked() {
        app.launch()
        sleep(10)
        home()
        let lock = NSSelectorFromString("pressLockButton")
        XCUIDevice.shared.perform(lock)
        sleep(2)
        push(message(lena, "Lena", "Are we still on for dinner tonight? 🍝", id: 5040))
        sleep(10)
        shot("9-01-locked-message", wide: 603)
        push(call("incoming-call"))
        sleep(10)
        shot("9-02-locked-ring", wide: 603)
        push(call("missed-call"))
        sleep(10)
        shot("9-03-locked-missed", wide: 603)
    }
}
