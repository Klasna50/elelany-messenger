import XCTest

/// Temporary: walks through the website in the simulated iPhone's Safari, with made-up chats, and takes pictures.
/// The page itself tells where things are (watch.js, by way of /tmp/where.json), so this only taps there.
final class SafariWalk: XCTestCase {
    struct Page: Decodable {
        let site: String
        let time: Double
        let places: [String: [CGFloat]]
        let height: CGFloat
        let page: CGFloat
        let tapped: [CGFloat]
    }

    let home = XCUIApplication(bundleIdentifier: "com.apple.springboard")
    var app = XCUIApplication(bundleIdentifier: "com.apple.mobilesafari")
    var size = CGSize.zero
    /// Where the page begins on the screen.
    var top: CGFloat = 62
    var site = "4173"

    override func setUp() {
        continueAfterFailure = true
        size = XCUIScreen.main.screenshot().image.size
    }

    func say(_ text: String) { print("STEP \(Date()) \(text)") }

    func shot(_ name: String, wide: CGFloat = 300) {
        let image = XCUIScreen.main.screenshot().image
        let small = CGSize(width: wide, height: wide * image.size.height / image.size.width)
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        let jpeg = UIGraphicsImageRenderer(size: small, format: format).jpegData(withCompressionQuality: 0.55) { _ in
            image.draw(in: CGRect(origin: .zero, size: small))
        }
        try? jpeg.write(to: URL(fileURLWithPath: "/tmp/shots/\(name).jpg"))
        say("picture \(name), seen \(page()?.height ?? 0) of \(page()?.page ?? 0)")
    }

    func page() -> Page? {
        guard let data = try? Data(contentsOf: URL(fileURLWithPath: "/tmp/where-\(site).json")) else { return nil }
        return try? JSONDecoder().decode(Page.self, from: data)
    }

    func at(_ x: CGFloat, _ y: CGFloat) -> XCUICoordinate {
        home.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: x, dy: y))
    }

    func wait(for name: String, _ seconds: Int = 90) -> Bool {
        for _ in 0..<seconds {
            if let page = page(), page.places[name] != nil, Date().timeIntervalSince1970 * 1000 - page.time < 3000 { return true }
            sleep(1)
        }
        return false
    }

    @discardableResult
    func press(_ name: String, _ picture: String, atOnce: Bool = false, then next: String? = nil, quiet: Bool = false) -> Bool {
        // What the page tells about itself can be late on a busy machine.
        for _ in 0..<60 {
            if let page = page(), Date().timeIntervalSince1970 * 1000 - page.time < 1500 { break }
            usleep(200_000)
        }
        guard let page = page(), let place = page.places[name], place[1] > 0, place[1] < page.height else {
            say("no \(name) in view for \(picture), only \(self.page()?.places.keys.sorted() ?? [])")
            return false
        }
        at(place[0], top + place[1]).tap()
        if atOnce { shot("\(picture)-at-once") }
        sleep(2)
        if let next = next, !wait(for: next, 3) {
            say("\(picture) NEEDS A SECOND TAP")
            shot("\(picture)-first-tap")
            at(place[0], top + place[1]).tap()
            sleep(2)
        } else if quiet { say("\(picture) with one tap") }
        if !quiet { shot(picture) }
        return true
    }

    func twice(_ name: String, _ picture: String, pause: Double = 0.1) {
        guard let place = page()?.places[name] else { return say("no \(name) for \(picture)") }
        let spot = at(place[0], top + place[1])
        if !tapTwice(at: spot.screenPoint, pause: pause) { spot.doubleTap() }
        sleep(3)
        shot(picture)
    }

    /// Two taps as a finger makes them. XCTest's own doubleTap leaves 5 ms between them, which nobody can do.
    /// XCTest has this only inside, so it is called by name.
    func tapTwice(at point: CGPoint, pause: Double) -> Bool {
        typealias NewRecord = @convention(c) (AnyObject, Selector, NSString, Int) -> Unmanaged<AnyObject>
        typealias NewPath = @convention(c) (AnyObject, Selector, CGPoint, Double) -> Unmanaged<AnyObject>
        typealias LiftUp = @convention(c) (AnyObject, Selector, Double) -> Void
        typealias AddPath = @convention(c) (AnyObject, Selector, AnyObject) -> Void
        typealias Play = @convention(c) (AnyObject, Selector, UnsafeMutableRawPointer?) -> Bool

        func code(_ type: AnyClass, _ name: String) -> IMP? {
            guard let method = class_getInstanceMethod(type, NSSelectorFromString(name)) else {
                say("XCTest has no \(type) \(name)")
                return nil
            }
            return method_getImplementation(method)
        }
        func empty(_ type: AnyClass) -> AnyObject? {
            guard let made = class_createInstance(type, 0) else { return nil }
            // One more owner, so that it is never given back twice.
            return Unmanaged.passRetained(made as AnyObject).takeUnretainedValue()
        }
        guard let recordType = NSClassFromString("XCSynthesizedEventRecord"), let pathType = NSClassFromString("XCPointerEventPath"),
              let newRecord = code(recordType, "initWithName:interfaceOrientation:"), let add = code(recordType, "addPointerEventPath:"),
              let play = code(recordType, "synthesizeWithError:"), let newPath = code(pathType, "initForTouchAtPoint:offset:"),
              let liftUp = code(pathType, "liftUpAtOffset:"), let bareRecord = empty(recordType) else { return false }

        let record = unsafeBitCast(newRecord, to: NewRecord.self)(bareRecord, NSSelectorFromString("initWithName:interfaceOrientation:"), "twice", 1).takeUnretainedValue()
        let down = 0.06
        for start in [0, down + pause] {
            guard let bare = empty(pathType) else { return false }
            let path = unsafeBitCast(newPath, to: NewPath.self)(bare, NSSelectorFromString("initForTouchAtPoint:offset:"), point, start).takeUnretainedValue()
            unsafeBitCast(liftUp, to: LiftUp.self)(path, NSSelectorFromString("liftUpAtOffset:"), start + down)
            unsafeBitCast(add, to: AddPath.self)(record, NSSelectorFromString("addPointerEventPath:"), path)
        }
        let done = unsafeBitCast(play, to: Play.self)(record, NSSelectorFromString("synthesizeWithError:"), nil)
        say("two taps, \(Int(pause * 1000)) ms between them: \(done)")
        return done
    }

    func write(_ text: String) {
        guard app.keyboards.firstMatch.waitForExistence(timeout: 3) else { return say("NO KEYBOARD for \(text)") }
        app.typeText(text)
        usleep(500_000)
    }

    func closeKeyboard() {
        let done = app.buttons.matching(NSPredicate(format: "label ==[c] 'done'")).firstMatch
        guard done.exists else { return say("no Done button") }
        done.tap()
        sleep(2)
    }

    func begin(_ tag: String, on site: String) -> Bool {
        self.site = site
        guard wait(for: "mira") else {
            shot("\(tag)-00-nothing")
            XCTFail("the page has not come up")
            return false
        }
        sleep(3)
        shot("\(tag)-01-list", wide: 402)
        // The first tap closes a hint of Safari's own.
        for _ in 1...2 {
            at(245, 102).tap()
            sleep(2)
        }
        if let tapped = page()?.tapped, tapped.count == 2 { top = 102 - tapped[1] }
        say("the page begins at \(top), seen \(page()?.height ?? 0)")
        return true
    }

    /// Writing, sending, emojis, scrolling.
    func walk(_ tag: String, on site: String) {
        guard begin(tag, on: site) else { return }
        // In the released version the banner stands in front of the message box.
        if tag == "live" { press("dismiss", "live-01-banner-closed") }
        press("mira", "\(tag)-02-chat", then: "composer")
        press("composer", "\(tag)-03-keyboard", atOnce: true)
        write("Hello there")
        shot("\(tag)-04-written")
        press("send", "\(tag)-05-sent", atOnce: true)
        sleep(4)
        shot("\(tag)-06-answered")
        write("This one is longer and needs more than one line in the chat")
        press("send", "\(tag)-07-long-one")
        sleep(4)
        press("smiley", "\(tag)-08-emojis", atOnce: true)
        press("emoji", "\(tag)-09-emoji-written")
        press("smiley", "\(tag)-10-smiley-again", atOnce: true)
        // At the end of the chat a finger must not pull the whole page along.
        let end = top + (page()?.places["composer"]?[1] ?? 310) - 60
        at(200, end).press(forDuration: 0.05, thenDragTo: at(200, end - 120))
        sleep(1)
        shot("\(tag)-10-pulled")
        closeKeyboard()
        shot("\(tag)-11-keyboard-away")
        at(200, 300).press(forDuration: 0.05, thenDragTo: at(200, 620))
        sleep(2)
        shot("\(tag)-12-scrolled")
        press("composer", "\(tag)-13-keyboard-while-reading")
        closeKeyboard()
    }

    /// Answering, the search for animated emojis, going in and out of a chat, settings, search.
    func walkOn(_ tag: String, on site: String) {
        guard begin("\(tag)-b", on: site) else { return }
        press("mira", "\(tag)-19-chat", then: "composer")
        press("bubble", "\(tag)-20-message-buttons")
        press("more", "\(tag)-21-more")
        press("answer", "\(tag)-21-answer", atOnce: true)
        closeKeyboard()
        press("smiley", "\(tag)-22-panel-from-rest", atOnce: true)
        press("animated", "\(tag)-23-animated", then: "find")
        press("find", "\(tag)-24-find", atOnce: true)
        write("cat")
        shot("\(tag)-25-found")
        press("cancel", "\(tag)-26-find-left", atOnce: true)
        press("find", "\(tag)-26-find-again", quiet: true)
        press("composer", "\(tag)-26-box-from-search", atOnce: true)
        closeKeyboard()
        press("smiley", "\(tag)-27-emojis", quiet: true)
        press("smiley", "\(tag)-27-keyboard-again", atOnce: true)
        closeKeyboard()
        press("back", "\(tag)-14-list-again", then: "mira")
        for i in 1...4 {
            press("mira", "\(tag)-open-\(i)", then: "composer", quiet: true)
            press("back", "\(tag)-back-\(i)", then: "mira", quiet: true)
        }
        press("settings", "\(tag)-15-settings", then: "close")
        press("close", "\(tag)-16-settings-closed")
        press("search", "\(tag)-17-search")
        closeKeyboard()
        shot("\(tag)-18-search-left")
    }

    func testNew() { walk("new", on: "4173") }

    func testRest() { walkOn("new", on: "4173") }

    /// The keyboard alone, with each of the ways to keep the page in its place.
    func testKeyboard() {
        let site = ((try? String(contentsOfFile: "/tmp/this-site", encoding: .utf8)) ?? "4173").trimmingCharacters(in: .whitespacesAndNewlines)
        let tag = "keys-\(site)"
        guard begin(tag, on: site) else { return }
        press("mira", "\(tag)-02-chat", then: "composer", quiet: true)
        for i in 1...3 {
            press("composer", "\(tag)-03-keyboard-\(i)")
            closeKeyboard()
        }
        twice("composer", "\(tag)-03-keyboard-twice")
        closeKeyboard()
        twice("smiley", "\(tag)-04-smiley-twice")
        press("composer", "\(tag)-04-box-after-it")
        closeKeyboard()
        press("smiley", "\(tag)-04-emojis", quiet: true)
        sleep(1)
        press("smiley", "\(tag)-05-keyboard-again")
        closeKeyboard()
        press("bubble", "\(tag)-06-buttons", quiet: true)
        press("more", "\(tag)-07-more", then: "answer", quiet: true)
        press("answer", "\(tag)-08-answer")
        // A tap into something written before: the cursor must be where the finger was.
        write("Hello there my friend")
        closeKeyboard()
        if let place = page()?.places["composer"] {
            at(110, top + place[1]).tap()
            usleep(900_000)
            write("X")
            shot("\(tag)-09-draft")
            closeKeyboard()
        }
        press("smiley", "\(tag)-10-emojis", quiet: true)
        press("composer", "\(tag)-11-box-with-panel")
        closeKeyboard()
        press("smiley", "\(tag)-12-emojis", quiet: true)
        twice("composer", "\(tag)-13-box-with-panel-twice")
        closeKeyboard()
    }

    /// Two quick taps, as people do out of habit.
    /// Goes back from a chat with two taps, as fast as /tmp/this-pause says. Does Safari zoom in?
    func testBack() {
        let read = { (path: String) in ((try? String(contentsOfFile: path, encoding: .utf8)) ?? "").trimmingCharacters(in: .whitespacesAndNewlines) }
        let site = read("/tmp/this-site"), pause = Double(read("/tmp/this-pause")) ?? 80
        let tag = "back-\(site)-\(Int(pause))"
        guard begin(tag, on: site) else { return }
        press("mira", "\(tag)-02-chat", then: "composer", quiet: true)
        let before = page()?.height ?? 0
        twice("back", "\(tag)-03-list", pause: pause / 1000)
        let after = page()?.height ?? 0
        say("BACK on \(site) with \(Int(pause)) ms: \(after < before * 0.9 ? "ZOOMED" : "no zoom") (\(Int(before)) to \(Int(after)))")
    }

    func testTwice() {
        let site = ((try? String(contentsOfFile: "/tmp/this-site", encoding: .utf8)) ?? "4173").trimmingCharacters(in: .whitespacesAndNewlines)
        guard begin("twice-\(site)", on: site) else { return }
        for pause in [0.08, 0.17] {
            let tag = "twice-\(site)-\(Int(pause * 1000))"
            if pause > 0.1 {
                app.open(URL(string: "http://localhost:\(site)/")!)
                sleep(4)
                guard wait(for: "mira") else { return say("no list for \(tag)") }
            }
            twice("mira", "\(tag)-02-chat", pause: pause)
            twice("bubble", "\(tag)-03-buttons", pause: pause)
            twice("composer", "\(tag)-04-keyboard", pause: pause)
            closeKeyboard()
            twice("smiley", "\(tag)-05-emojis", pause: pause)
            twice("emoji", "\(tag)-06-two-emojis", pause: pause)
            twice("smiley", "\(tag)-07-keyboard-again", pause: pause)
            closeKeyboard()
            twice("back", "\(tag)-08-list", pause: pause)
        }
    }

    func press(any labels: [String], in place: XCUIApplication, _ picture: String) -> Bool {
        let found = place.descendants(matching: .any).matching(NSPredicate(format: "label IN %@ OR identifier IN %@", labels, labels)).firstMatch
        guard found.waitForExistence(timeout: 5) else {
            shot("\(picture)-missing")
            say("no \(labels) in \(place.debugDescription.split(separator: "\n").filter { $0.contains("Button") && !$0.contains("WebView") }.suffix(12).joined(separator: " / "))")
            return false
        }
        for _ in 0..<20 where !found.isEnabled { sleep(1) }
        found.tap()
        sleep(2)
        shot(picture)
        return true
    }

    /// The website as an app on the home screen, which is how its own banner tells people to use it.
    func testHomeScreen() {
        let port = ((try? String(contentsOfFile: "/tmp/this-site", encoding: .utf8)) ?? "4173").trimmingCharacters(in: .whitespacesAndNewlines)
        guard begin("home-a", on: port) else { return }
        // Its own words would be taken for Safari's button.
        press("dismiss", "home-a-banner-closed")
        let share = app.buttons["ShareButton"]
        if share.waitForExistence(timeout: 3) && share.isHittable {
            share.tap()
            sleep(2)
            shot("home-a-share")
        } else {
            // Safari 26 keeps it in the menu behind the three dots, Safari 27 in the page's menu.
            if ProcessInfo.processInfo.operatingSystemVersion.majorVersion < 27 { at(343, 815).tap() } else { at(114, 815).tap() }
            sleep(2)
            shot("home-b-more")
            guard press(any: ["Share"], in: app, "home-c-share") else { return XCTFail("no Share button") }
        }
        let add = app.descendants(matching: .any).matching(NSPredicate(format: "label == 'Add to Home Screen'")).firstMatch
        let more = app.descendants(matching: .any).matching(NSPredicate(format: "label IN {'View More', 'More'}")).firstMatch
        if !add.exists && more.exists {
            more.tap()
            sleep(2)
            shot("home-c-view-more")
        }
        for _ in 0..<5 where !(add.exists && add.frame.minY > 0 && add.frame.maxY < 820) {
            at(200, 760).press(forDuration: 0.05, thenDragTo: at(200, 480))
            sleep(1)
        }
        shot("home-c-looked-for")
        guard press(any: ["Add to Home Screen"], in: app, "home-d-add"), press(any: ["Add"], in: app, "home-e-added") else { return XCTFail("not added") }
        // Safari makes way for the page of the home screen that has the new icon.
        guard press(any: ["Elelany"], in: home, "home-f-opened") else { return XCTFail("no icon") }
        app = XCUIApplication(bundleIdentifier: "com.apple.webapp")
        site = "\(port)-app"
        for i in 1...14 where page() == nil {
            sleep(15)
            shot("home-g-waiting-\(i)")
        }
        walk("home", on: "\(port)-app")
        press("back", "home-14-list-again", then: "mira")
        press("settings", "home-15-settings", then: "close")
        press("close", "home-16-settings-closed")
    }
}
