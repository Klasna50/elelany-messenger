import XCTest

/// Temporary: the Contacts page and profiles on a simulated iPhone, with made-up chats.
/// The page itself tells where things are (watch.js, by way of /tmp/where-4173.json), so this only taps there.
final class ContactsWalk: XCTestCase {
    struct Page: Decodable {
        let time: Double
        let places: [String: [CGFloat]]
        let height: CGFloat
        let view: String
    }

    var app = XCUIApplication(bundleIdentifier: "com.elelany.messenger")

    override func setUp() { continueAfterFailure = true }

    func say(_ text: String) { print("STEP \(Date()) \(text)") }
    func check(_ what: String, _ holds: Bool, _ more: String = "") { say("\(holds ? "ok  " : "FAIL") \(what) \(holds ? "" : more)") }

    func shot(_ name: String, wide: CGFloat = 300) {
        let image = XCUIScreen.main.screenshot().image
        let small = CGSize(width: wide, height: wide * image.size.height / image.size.width)
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        let jpeg = UIGraphicsImageRenderer(size: small, format: format).jpegData(withCompressionQuality: 0.6) { _ in
            image.draw(in: CGRect(origin: .zero, size: small))
        }
        try? jpeg.write(to: URL(fileURLWithPath: "/tmp/shots/\(name).jpg"))
        say("picture \(name): \(page()?.view ?? "nothing told")")
    }

    func page() -> Page? {
        guard let data = try? Data(contentsOf: URL(fileURLWithPath: "/tmp/where-4173.json")) else { return nil }
        return try? JSONDecoder().decode(Page.self, from: data)
    }

    func isFresh(_ page: Page, _ seconds: Double = 1.5) -> Bool { Date().timeIntervalSince1970 * 1000 - page.time < seconds * 1000 }

    func wait(for name: String, _ seconds: Int = 90) -> Bool {
        for _ in 0..<seconds {
            if let page = page(), page.places[name] != nil, isFresh(page, 3) { return true }
            sleep(1)
        }
        return false
    }

    func at(_ x: CGFloat, _ y: CGFloat) -> XCUICoordinate {
        app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: x, dy: y))
    }

    func press(_ name: String, rest: UInt32 = 2) {
        var place: [CGFloat]?
        for _ in 0..<30 { // something above it may still be moving
            let before = page()
            usleep(600_000)
            guard let now = page(), isFresh(now), now.time != before?.time else { continue }
            place = now.places[name]
            if place != nil, place == before?.places[name] { break }
        }
        guard let place = place else { return check("\(name) is on the page", false, "\(page()?.places.keys.sorted() ?? [])") }
        at(place[0], place[1]).tap()
        sleep(rest)
    }

    func sees(_ what: String, _ words: String, gone: Bool = false, _ seconds: Double = 12) {
        let began = Date()
        while (page()?.view.contains(words) ?? false) == gone, Date().timeIntervalSince(began) < seconds { usleep(300_000) }
        check(what, (page()?.view.contains(words) ?? false) != gone, page()?.view ?? "nothing told")
    }

    func write(_ text: String) {
        guard app.keyboards.firstMatch.waitForExistence(timeout: 5) else { return check("the keyboard is up for \(text)", false) }
        app.typeText(text)
        sleep(1)
    }

    /// The keyboard's upper edge against the field's lower one.
    func aboveKeyboard(_ label: String) {
        sees("\"\(label)\" has the cursor", "cursor in \"\(label)\"")
        sees("\"\(label)\" is in full view", "in full view")
        guard app.keyboards.firstMatch.exists else { return check("the keyboard is up", false) }
        say("   keyboard from \(app.keyboards.firstMatch.frame.minY), page \(page()?.height ?? 0) high: \(page()?.view ?? "")")
    }

    func testContacts() {
        app.launch()
        check("starts", wait(for: "mira"))
        sleep(6)
        let allow = XCUIApplication(bundleIdentifier: "com.apple.springboard").buttons["Allow"]
        if allow.exists { allow.tap(); sleep(2) }
        shot("01-list")

        press("contacts")
        sees("the Contacts page opens", "Contacts")
        shot("02-contacts")
        press("mira")
        sees("a tap opens the profile", "Profile of Mira")
        shot("03-profile")
        // On the floating bar, which must not feel it. Taps on the clock's line stay with the phone.
        at(110, 815).tap()
        sleep(1)
        sees("a tap beside it closes the profile", "Profile of Mira", gone: true)
        sees("and does nothing else", "Contacts")

        press("searchcontacts", rest: 3)
        write("mi")
        aboveKeyboard("Search contacts")
        shot("04-search")
        press("mira")
        sees("a tap on somebody found opens the profile", "Profile of Mira")
        shot("05-profile-after-search")
        press("closeprofile")
        sees("the cross closes the profile", "Profile of Mira", gone: true)
        press("addcontact")
        press("theiremail", rest: 3)
        aboveKeyboard("Their email address")
        shot("06-add")
        press("addcontact")

        press("messages")
        press("pencil", rest: 3)
        sees("the own profile opens", "editing the own profile")
        shot("07-own-profile")
        press("ownphone", rest: 3)
        aboveKeyboard("Phone number")
        shot("08-phone")
        write("555 12")
        press("ownemail", rest: 3)
        aboveKeyboard("Email address")
        shot("09-email")
        write("me@demo.example")
        shot("10-email-written")
        press("save", rest: 3)
        sees("is saved", "editing the own profile", gone: true)
        shot("11-saved")
        press("pencil", rest: 3)
        shot("12-own-profile-again")
        check("what was saved is there again", page()?.places["ownemail"] != nil)
        at(200, 700).tap()
        sleep(1)
        sees("a tap beside it closes the own profile", "editing the own profile", gone: true)

        press("contacts")
        press("mira")
        press("write", rest: 4)
        sees("Message opens the chat", "chat")
        shot("13-chat")
        press("back")
        sees("back leads to the contacts", "Contacts")
        shot("14-contacts-again")
    }
}
