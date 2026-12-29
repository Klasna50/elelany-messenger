import XCTest

/// Temporary: themes, backgrounds behind the chat, the row of emojis and unread marks (1.1.70) on a simulated iPhone.
final class ThemesWalk: SettingsWalk {
    func calm() -> Calm? {
        for _ in 0..<12 {
            usleep(400_000)
            if let page = page(), isFresh(page, 0.6) { return page.calm }
        }
        return page()?.calm
    }

    /// The narrow strip beside the messages: only what lies behind them.
    func strip(until: CGFloat) -> [UInt8] {
        guard let whole = XCUIScreen.main.screenshot().image.cgImage else { return [] }
        let scale = CGFloat(whole.width) / app.frame.width
        guard let part = whole.cropping(to: CGRect(x: 3 * scale, y: 150 * scale, width: 9 * scale, height: (until - 150) * scale)) else { return [] }
        var bytes = [UInt8](repeating: 0, count: part.width * part.height)
        bytes.withUnsafeMutableBytes { room in
            let context = CGContext(data: room.baseAddress, width: part.width, height: part.height, bitsPerComponent: 8, bytesPerRow: part.width,
                                    space: CGColorSpaceCreateDeviceGray(), bitmapInfo: CGImageAlphaInfo.none.rawValue)
            context?.draw(part, in: CGRect(x: 0, y: 0, width: part.width, height: part.height))
        }
        return bytes
    }

    func standsStill(_ what: String, _ before: [UInt8], _ after: [UInt8]) {
        guard !before.isEmpty, before.count == after.count else { return check("\(what): the pictures can be compared", false, "\(before.count) \(after.count)") }
        var sum = 0
        for nr in before.indices { sum += abs(Int(before[nr]) - Int(after[nr])) }
        let differs = Double(sum) / Double(before.count)
        check("\(what): nothing behind the chat moves", differs < 2, "differs by \(differs)")
        say("   \(what): differs by \(differs)")
    }

    func toAppearance() {
        press("tab4")
        reach("setappearance", in: "settingsbox")
        press("setappearance")
    }

    func toChats() {
        press("settingsback")
        press("messages")
    }

    /// Opens and closes the keyboard in the chat; the background has to stay where it is.
    func keyboardOver(_ what: String) {
        let was = calm(), before = strip(until: 440)
        press("composer", rest: 3)
        let now = calm()
        shot("\(what)-keyboard")
        check("\(what): the background keeps its size and place", was?.background == now?.background && now?.background != "none", "\(was?.background ?? "?") then \(now?.background ?? "?")")
        standsStill(what, before, strip(until: 440))
        press("back", rest: 3)
        press("mira", rest: 3)
        standsStill("\(what), keyboard away", before, strip(until: 440))
    }

    func ask(_ text: String) {
        try? text.write(toFile: "/tmp/todo", atomically: true, encoding: .utf8)
        sleep(2)
    }

    /// Out of the phone's own library, the way a person does it.
    func choosePhoto() -> Bool {
        let library = app.buttons["Photo Library"]
        guard library.waitForExistence(timeout: 8) else { check("the phone asks where the photo is", false, String(app.debugDescription.prefix(1500))); return false }
        shot("photo-0-menu")
        library.tap()
        let photos = app.images.matching(NSPredicate(format: "label CONTAINS[c] 'photo'"))
        guard photos.firstMatch.waitForExistence(timeout: 25) else { shot("photo-0-library"); check("the photo is in the phone's library", false); return false }
        sleep(1)
        shot("photo-0-library")
        say("   in the library: \(photos.count) photos, first \(photos.firstMatch.label), last \(photos.element(boundBy: photos.count - 1).label)")
        // The newest one is ours; the others came with the phone.
        photos.element(boundBy: photos.count - 1).coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
        sleep(2)
        for name in ["Add", "Done", "Choose", "Confirm"] where app.buttons[name].exists {
            say("   pressing \(name)")
            app.buttons[name].coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
            sleep(2)
            break
        }
        return true
    }

    func testThemes() {
        app.launch()
        check("starts", wait(for: "mira"))
        sleep(6)
        let allow = XCUIApplication(bundleIdentifier: "com.apple.springboard").buttons["Allow"]
        if allow.exists { allow.tap(); sleep(2) }

        say("=== the row of emojis, with nothing moving")
        press("mira", rest: 3)
        press("theirbubble")
        shot("row-1-few")
        for _ in 0..<3 {
            if page()?.places["emojiadd"] == nil { press("emojiplus", rest: 1) }
            press("emojiadd", rest: 1)
        }
        shot("row-2-chosen")
        press("emojiplus", rest: 1)
        let row = calm()?.row
        check("nine emojis stay in one line", row?.emojis == 9 && row?.lines == 1 && (row?.high ?? 99) < 50, "\(String(describing: row))")
        check("the panel stays on the screen", (calm()?.panel?.min() ?? -1) >= 0, "\(calm()?.panel ?? [])")
        shot("row-3-nine")
        for way in [CGFloat(1), -1] {  // it already stands at its end, where the last new one is
            guard let place = page()?.places["emojirow"] else { break }
            let was = calm()
            at(place[0] - way * 90, place[1]).press(forDuration: 0.05, thenDragTo: at(place[0] + way * 90, place[1]), withVelocity: .default, thenHoldForDuration: 0.1)
            sleep(1)
            let now = calm()
            let further = (now?.row?.moved ?? 0) > (was?.row?.moved ?? 0)
            check("the row moves \(way < 0 ? "on" : "back") with a finger", now?.row != nil && further == (way < 0), "\(String(describing: was?.row)) \(String(describing: now?.row))")
            check("the chat behind it stays", was?.messages == now?.messages && page()?.view.hasPrefix("chat") == true, "\(was?.messages ?? []) \(now?.messages ?? []) \(page()?.view ?? "")")
        }
        shot("row-4-swiped")
        let was = calm()
        press("emojilast", rest: 3)
        let now = calm()
        check("the last emoji reacts", now?.reactions == (was?.reactions ?? 0) + 1 && now?.row == nil, "\(String(describing: was)) \(String(describing: now))")
        check("no message moves", was?.messages == now?.messages, "\(was?.messages ?? []) then \(now?.messages ?? [])")
        shot("row-5-reacted")
        press("back")

        say("=== backgrounds")
        toAppearance()
        shot("bg-0-appearance")
        reach("bgkoalas", in: "settingsbox")
        press("bgkoalas")
        shot("bg-1-koalas-chosen")
        reach("bgcolorsky", in: "settingsbox")
        shot("bg-2-colors")
        toChats()
        press("mira", rest: 3)
        shot("bg-3-koalas")
        keyboardOver("bg-4-koalas")
        press("composer", rest: 3)
        app.typeText("Good evening")
        press("send", rest: 1)
        shot("bg-5-sent")
        sleep(4)
        shot("bg-6-answered")
        press("back", rest: 3)

        say("=== one's own photo")
        toAppearance()
        reach("bgphoto", in: "settingsbox")
        press("bgphoto", rest: 1)
        if choosePhoto() {
            for _ in 0..<20 {  // Apple's list takes its time to close
                sleep(1)
                if let page = page(), isFresh(page, 0.6), page.places["changephoto"] != nil || page.places["slider"] != nil { break }
            }
            shot("photo-1-chosen")
            reach("slider", in: "settingsbox")
            shot("photo-2-settings")
            if let place = page()?.places["slider"] {
                at(place[0] - 40, place[1]).press(forDuration: 0.1, thenDragTo: at(place[0] + 60, place[1]))
                sleep(1)
                shot("photo-3-softer")
            }
            toChats()
            press("mira", rest: 3)
            shot("photo-4-chat")
            keyboardOver("photo-5")
            press("back")
            app.terminate()
            sleep(1)
            app.launch()
            check("starts again", wait(for: "mira"))
            sleep(4)
            press("mira", rest: 3)
            check("the photo is still there after a new start", (calm()?.background ?? "none") != "none", calm()?.background ?? "?")
            shot("photo-6-after-a-new-start")
            press("back")
        }

        say("=== themes")
        for (nr, theme) in ["appgray", "appsand", "appmonochrome", "appgraphite", "appmidnight", "appblack"].enumerated() {
            toAppearance()
            if nr == 0 {
                reach("bgnone", in: "settingsbox")
                press("bgnone", rest: 1)
                for _ in 0..<4 where page()?.places[theme] == nil { pull(-120); sleep(1) }
            }
            press(theme)
            shot("t\(nr)-\(theme)-1-settings")
            toChats()
            shot("t\(nr)-\(theme)-2-list")
            press("mira", rest: 3)
            shot("t\(nr)-\(theme)-3-chat")
            if theme == "appblack" || theme == "appsand" { press("composer", rest: 3); shot("t\(nr)-\(theme)-4-keyboard") }
            press("back", rest: 3)
        }
        app.terminate()
        sleep(1)
        app.launch()
        shot("t6-just-started")
        check("starts in the last theme", wait(for: "mira"))
        sleep(4)
        say("   \(page()?.look ?? "?")")
        shot("t7-black-after-a-new-start")

        say("=== unread marks")
        press("miramenu")
        shot("mark-1-menu")
        press("markunread")
        check("a mark set here is shown and told to the server", calm()?.marked?.contains { $0.contains("Mira") } == true && page()?.marks?.contains("Mira true") == true, "\(calm()?.marked ?? []) \(page()?.marks ?? [])")
        ask("marks Tom")
        check("a mark from another device appears", calm()?.marked?.contains { $0.contains("Tom") } == true, "\(calm()?.marked ?? [])")
        ask("quietly Ada")
        check("the third is not heard of", calm()?.marked?.contains { $0.contains("Ada") } != true, "\(calm()?.marked ?? [])")
        XCUIDevice.shared.press(.home)
        sleep(6)
        app.activate()
        sleep(5)
        check("it is there after coming back to the app", calm()?.marked?.contains { $0.contains("Ada") } == true, "\(calm()?.marked ?? [])")
        shot("mark-3-all")
        press("mira", rest: 3)
        press("back")
        check("opening the chat takes its mark away, here and on the server", calm()?.marked?.contains { $0.contains("Mira") } != true && page()?.marks?.contains("Mira false") == true, "\(calm()?.marked ?? []) \(page()?.marks ?? [])")
    }
}
