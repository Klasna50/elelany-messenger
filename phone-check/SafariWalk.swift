import XCTest

/// Temporary: "Edit profile" and the settings of the website in the simulated iPhone's Safari, with made-up chats.
/// The page itself tells where things are (watch.js, by way of /tmp/where-<port>.json), so this only taps there.
final class SafariWalk: XCTestCase {
    struct Page: Decodable {
        let time: Double
        let places: [String: [CGFloat]]
        let height: CGFloat
        let page: CGFloat
        let tapped: [CGFloat]
        let view: String
    }

    let home = XCUIApplication(bundleIdentifier: "com.apple.springboard")
    let app = XCUIApplication(bundleIdentifier: "com.apple.mobilesafari")
    /// Where the page begins on the screen.
    var top: CGFloat = 62
    var site = "4173"

    override func setUp() { continueAfterFailure = true }

    func say(_ text: String) { print("STEP \(Date()) \(text)") }

    func shot(_ name: String, wide: CGFloat = 300) {
        let image = XCUIScreen.main.screenshot().image
        let small = CGSize(width: wide, height: wide * image.size.height / image.size.width)
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        let jpeg = UIGraphicsImageRenderer(size: small, format: format).jpegData(withCompressionQuality: 0.6) { _ in
            image.draw(in: CGRect(origin: .zero, size: small))
        }
        try? jpeg.write(to: URL(fileURLWithPath: "/tmp/shots/\(site)-\(name).jpg"))
        say("\(site) picture \(name), seen \(page()?.height ?? 0) of \(page()?.page ?? 0): \(page()?.view ?? "nothing told")")
    }

    func page() -> Page? {
        guard let data = try? Data(contentsOf: URL(fileURLWithPath: "/tmp/where-\(site).json")) else { return nil }
        return try? JSONDecoder().decode(Page.self, from: data)
    }

    func isFresh(_ page: Page, _ seconds: Double = 1.5) -> Bool { Date().timeIntervalSince1970 * 1000 - page.time < seconds * 1000 }

    func at(_ x: CGFloat, _ y: CGFloat) -> XCUICoordinate {
        home.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: x, dy: y))
    }

    func wait(for name: String, _ seconds: Int = 90) -> Bool {
        for _ in 0..<seconds {
            if let page = page(), page.places[name] != nil, isFresh(page, 3) { return true }
            sleep(1)
        }
        return false
    }

    /// Where something is that a finger can get at: not behind the keyboard, which lies over the page here.
    func place(of name: String) -> [CGFloat]? {
        guard let page = page(), let place = page.places[name], place[1] > 0, place[1] < page.height - 8 else { return nil }
        return place
    }

    @discardableResult
    func press(_ name: String, rest: UInt32 = 2) -> Bool {
        var spot: [CGFloat]?
        for _ in 0..<12 { // something may still be moving
            let before = page()
            usleep(600_000)
            guard let now = page(), isFresh(now), now.time != before?.time else { continue }
            spot = place(of: name)
            if spot != nil, spot == before?.places[name] { break }
        }
        guard let spot = spot else {
            say("\(site) no \(name) in view, only \(page()?.places.keys.sorted() ?? [])")
            return false
        }
        at(spot[0], top + spot[1]).tap()
        sleep(rest)
        return true
    }

    func within() -> String { ["ownname", "ownabout", "ownphone", "ownemail", "save"].filter { place(of: $0) != nil }.joined(separator: " ") }

    var keyboardIsUp: Bool { app.keyboards.firstMatch.exists }

    func write(_ text: String) {
        guard app.keyboards.firstMatch.waitForExistence(timeout: 4) else { return say("\(site) NO KEYBOARD for \(text)") }
        app.typeText(text)
        sleep(1)
    }

    func closeKeyboard() {
        guard keyboardIsUp else { return }
        let done = app.buttons.matching(NSPredicate(format: "label ==[c] 'done'")).firstMatch
        if done.exists { done.tap() } else { say("\(site) no Done button"); press("owntext") }
        sleep(2)
    }

    func testOwn() {
        site = ((try? String(contentsOfFile: "/tmp/this-site", encoding: .utf8)) ?? "4173").trimmingCharacters(in: .whitespacesAndNewlines)
        guard wait(for: "mira") else {
            shot("00-nothing")
            return XCTFail("the page has not come up")
        }
        sleep(3)
        // The first tap closes a hint of Safari's own.
        for _ in 1...2 {
            at(245, 102).tap()
            sleep(2)
        }
        if let tapped = page()?.tapped, tapped.count == 2 { top = 102 - tapped[1] }
        if top > 80 { // a line of Safari's own above the page, which is gone while the keyboard is up
            shot("00-line-above-the-page")
            at(379, 78).tap()
            sleep(2)
            at(245, 102).tap()
            sleep(2)
            if let tapped = page()?.tapped, tapped.count == 2 { top = 102 - tapped[1] }
        }
        say("\(site) the page begins at \(top), seen \(page()?.height ?? 0)")
        shot("01-list")
        if place(of: "dismiss") != nil { press("dismiss") }

        press("pencil", rest: 3)
        say("\(site) AT ONCE keyboard \(keyboardIsUp), within reach: \(within())")
        shot("02-opened")
        closeKeyboard()
        shot("03-whole-window")
        for (name, label, text) in [("ownabout", "About you", "Hello"), ("ownphone", "Phone number", "55512"), ("ownemail", "Email address", "me@demo.example")] {
            if place(of: name) == nil { say("\(site) \(name) IS BEHIND THE KEYBOARD"); closeKeyboard() }
            press(name, rest: 3)
            say("\(site) \(label): keyboard \(keyboardIsUp), within reach: \(within()), \(page()?.view ?? "")")
            shot("04-\(name)")
            write(text)
            shot("05-\(name)-written")
        }
        if place(of: "save") == nil { say("\(site) SAVE IS BEHIND THE KEYBOARD"); closeKeyboard(); shot("06-keyboard-closed") }
        press("save", rest: 3)
        shot("07-saved")
        press("pencil", rest: 3)
        closeKeyboard()
        shot("08-opened-again")
        press("ownname", rest: 3)
        say("\(site) Name: keyboard \(keyboardIsUp), within reach: \(within())")
        shot("09-name")
        app.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: 14))
        sleep(1)
        if place(of: "save") == nil { say("\(site) SAVE IS BEHIND THE KEYBOARD"); closeKeyboard() }
        press("save", rest: 2)
        shot("10-without-a-name")
        closeKeyboard()
        shot("11-without-a-name-keyboard-closed")
        press("closeown")
        shot("12-closed")

        press("settings", rest: 3)
        shot("13-settings")
        for pulls in 0..<12 {
            guard place(of: "newpassword") == nil, let middle = page()?.places["settingsbox"] else { say("\(site) new password after \(pulls) pulls"); break }
            at(middle[0], top + middle[1] + 130).press(forDuration: 0.05, thenDragTo: at(middle[0], top + middle[1] - 130), withVelocity: .slow, thenHoldForDuration: 0.2)
            sleep(1)
        }
        press("newpassword", rest: 3)
        say("\(site) New password: \(page()?.view ?? "")")
        shot("14-new-password")
        closeKeyboard()
        press("close")
        shot("15-settings-closed")
    }
}
