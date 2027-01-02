import XCTest

/// Temporary: the ten updates of 2026-12-29 (1.1.73) on a simulated iPhone: swiping a chat in the list, and whether
/// the messages stand where they stood once the emoji picker is away again.
class SwipeWalk: SettingsWalk {
    struct Chat: Decodable {
        let name: String
        let time: String
        let number: String
        let row: [CGFloat]?
        let at: CGFloat
        let says: String
    }

    struct More: Decodable {
        let rows: [Chat]
        let marks: [String]
        let left: String
        let missing: Int
        let waiting: [String: Int]
        let listtop: CGFloat?
    }

    func more() -> More? {
        for _ in 0..<12 {
            usleep(300_000)
            guard let page = page(), isFresh(page, 0.7), let data = try? Data(contentsOf: URL(fileURLWithPath: "/tmp/where-4173.json")) else { continue }
            if let more = try? JSONDecoder().decode(More.self, from: data) { return more }
        }
        return nil
    }

    func chat(_ name: String) -> Chat? { more()?.rows.first { $0.name == name } }

    /// Where the chats begin, below their three tabs.
    func listTop() -> CGFloat { more()?.listtop ?? 440 }

    func toTop() {
        let top = listTop()
        for _ in 0..<2 { at(200, top + 60).press(forDuration: 0.03, thenDragTo: at(200, top + 260), withVelocity: .fast, thenHoldForDuration: 0); sleep(1) }
    }

    /// Scrolls the list until the chat lies clear of the menu bar, as a person does.
    func intoView(_ name: String) -> [CGFloat]? {
        for _ in 0..<8 {
            guard let row = chat(name)?.row, let page = page() else { break }
            let top = listTop()
            let bar = page.bars.barfrom ?? page.height - 110
            if row[1] >= top - 2, row[3] <= bar - 4 { return row }
            // Just as far as needed, and held at the end, or the list swings on past the place.
            let way = max(-200, min(200, row[1] < top ? top + 14 - row[1] : bar - 18 - row[3])), y: CGFloat = way > 0 ? top + 60 : 640
            at(330, y).press(forDuration: 0.05, thenDragTo: at(330, y + way + (way > 0 ? 10 : -10)), withVelocity: 250, thenHoldForDuration: 0.5)
            sleep(1)
        }
        check("\(name) can be reached in the list", false, "\(page()?.view ?? "") \(String(describing: chat(name)))")
        return nil
    }

    func swipe(_ name: String, _ way: CGFloat, _ speed: XCUIGestureVelocity = 350, from start: CGFloat = 0.3, down: CGFloat = 0, hold: TimeInterval = 0.1) {
        guard let row = intoView(name) else { return }
        let x = row[0] + (row[2] - row[0]) * start, y = (row[1] + row[3]) / 2
        at(x, y).press(forDuration: 0.03, thenDragTo: at(x + way, y + down), withVelocity: speed, thenHoldForDuration: hold)
        usleep(1_200_000)
    }

    /// iphone.sh starts and stops the film, and says through a file while one is being made.
    func film(_ name: String, _ act: () -> Void) {
        let runs = { FileManager.default.fileExists(atPath: "/tmp/film-runs") }
        try? name.write(toFile: "/tmp/film-start", atomically: true, encoding: .utf8)
        for _ in 0..<75 where !runs() { usleep(200_000) }
        usleep(700_000)
        act()
        sleep(1)
        // Not empty: iOS 26 writes no empty file.
        try? "stop".write(toFile: "/tmp/film-stop", atomically: true, encoding: .utf8)
        for _ in 0..<75 where runs() { usleep(200_000) }
    }

    func ask(_ text: String) {
        try? text.write(toFile: "/tmp/todo", atomically: true, encoding: .utf8)
        sleep(2)
    }

    func nothingLeft(_ what: String) {
        let left = more()?.left
        check("\(what): nothing is left of the movement", left == "", left ?? "nothing told")
    }

    func stands() -> [CGFloat] {
        for _ in 0..<12 {
            usleep(400_000)
            if let page = page(), isFresh(page, 0.6) { return page.calm?.messages ?? [] }
        }
        return []
    }

    func same(_ what: String, _ before: [CGFloat]) {
        let now = stands()
        let holds = !now.isEmpty && now.count == before.count && zip(now, before).allSatisfy { abs($0 - $1) <= 1 }
        check("\(what): every message stands where it stood", holds, "\(before) then \(now)")
    }

    /// A free place beside the messages.
    func beside() { at(6, 300).tap(); usleep(1_500_000) }

    func thereAndBack(_ what: String) {
        let before = stands()
        press("smiley", rest: 2)
        check("\(what): the picker is open", page()?.places["emojis"] != nil, "\(page()?.places.keys.sorted() ?? [])")
        beside()
        check("\(what): the picker is away, the chat still there", page()?.places["emojis"] == nil && page()?.places["composer"] != nil, "\(page()?.places.keys.sorted() ?? [])")
        nothingLeft(what)
        same(what, before)
    }

    func scroll(_ way: CGFloat) {
        let y: CGFloat = way > 0 ? 250 : 600
        at(200, y).press(forDuration: 0.03, thenDragTo: at(200, y + way), withVelocity: .fast, thenHoldForDuration: 0)
        usleep(1_800_000)
    }

    func testSwipes() {
        app.launch()
        check("starts", wait(for: "mira"))
        sleep(6)
        let allow = XCUIApplication(bundleIdentifier: "com.apple.springboard").buttons["Allow"]
        if allow.exists { allow.tap(); sleep(2) }
        shot("list-1", wide: 402)
        say("   " + (more()?.rows.map { "\($0.name) \($0.time)\($0.number.isEmpty ? "" : " (\($0.number))")" }.joined(separator: ", ") ?? "nothing told"))

        swipe("Tom", 100)
        var tom = chat("Tom")
        check("a short swipe uncovers the button", (80...96).contains(tom?.at ?? 0) && tom?.says == "Unread", "\(String(describing: tom)) \(page()?.view ?? "")")
        shot("swipe-1-open", wide: 402)
        press("swipeaction")
        tom = chat("Tom")
        check("the button marks the chat as unread", tom?.number == "1" && tom?.at == 0 && more()?.marks.contains("Tom true") == true, "\(String(describing: tom)) \(more()?.marks ?? [])")
        shot("swipe-2-unread", wide: 402)
        film("swipe") {
            swipe("Tom", 250, 250)
            sleep(1)
            swipe("Tom", 100, 250)
            sleep(1)
            swipe("Tom", -60, 250, from: 0.6)
        }
        tom = chat("Tom")
        check("a long swipe marks it as read again, and a small one back closes it", tom?.number == "" && tom?.at == 0 && more()?.marks.contains("Tom false") == true, "\(String(describing: tom)) \(more()?.marks ?? [])")
        swipe("Tom", 250)
        check("a long swipe marks it as unread", chat("Tom")?.number == "1", "\(String(describing: chat("Tom")))")
        ask("message Lena")
        sleep(1)
        check("a new message shows its number", chat("Lena")?.number == "1", "\(String(describing: chat("Lena")))")
        swipe("Lena", 250)
        sleep(1)
        check("a long swipe reads it, here and on the server", chat("Lena")?.number == "" && more()?.waiting["Lena"] == nil, "\(String(describing: chat("Lena"))) \(more()?.waiting ?? [:])")
        swipe("Tom", 60, .fast, hold: 0)
        say("   after a quick flick: \(String(describing: chat("Tom")?.at)) \(chat("Tom")?.says ?? "")")
        if let row = chat("Tom"), row.at == 0 { swipe("Tom", 100) }
        press("rowtom")
        check("a tap on the moved row only puts it back", chat("Tom")?.at == 0, "\(page()?.view ?? "")")
        swipe("Ada", 100)
        press("rowtom")
        say("   a tap on another chat while one is open: \(page()?.view ?? ""), \(String(describing: chat("Ada")?.at))")
        if page()?.view.hasPrefix("chat") == true { press("back") }
        if (chat("Ada")?.at ?? 0) > 0 { press("rowada") }
        swipe("Ada", -120, from: 0.7)
        check("a swipe to the left does nothing", chat("Ada")?.at == 0 && page()?.places["mira"] != nil, page()?.view ?? "")
        swipe("Ada", 100, from: 0.02)
        say("   a swipe that begins at the very left: \(String(describing: chat("Ada")?.at)) \(page()?.view ?? "")")
        if (chat("Ada")?.at ?? 0) > 0 { press("rowada") }
        toTop()
        let was = intoView("Weekend trip")?[1] ?? 0
        swipe("Weekend trip", 14, 500, from: 0.5, down: -170)
        let now = more()?.rows ?? []
        check("the list still scrolls", (now.first { $0.name == "Weekend trip" }?.row?[1] ?? was) < was - 60 && now.allSatisfy { $0.at == 0 }, "\(was) then \(String(describing: now.first { $0.name == "Weekend trip" }?.row))")
        toTop()

        // A long press must neither move the row nor bring up the phone's own menu.
        if let row = intoView("Ada") {
            at((row[0] + row[2]) / 2, (row[1] + row[3]) / 2).press(forDuration: 1.2)
            sleep(1)
            shot("swipe-4-long-press")
            say("   after a long press: \(page()?.view ?? "")")
            if page()?.view.hasPrefix("chat") == true { press("back") }
        }

        toTop()
        press("mira", rest: 3)
        sees("the chat is open", "Mira")
        nothingLeft("open")
        shot("chat-1", wide: 402)
        thereAndBack("at the end")
        film("picker") { thereAndBack("at the end, filmed") }
        scroll(260)
        thereAndBack("a little up")
        for _ in 0..<5 { scroll(330) }
        shot("chat-2-top")
        thereAndBack("at the top")
        for _ in 0..<6 { scroll(-330) }
        let before = stands()
        press("composer", rest: 3)
        press("smiley", rest: 3)
        shot("chat-3-picker", wide: 402)
        beside()
        same("keyboard, then picker, then neither", before)
        press("smiley", rest: 2)
        press("stickers")
        check("all pictures are there", more()?.missing == 0, "\(more()?.missing ?? -1)")
        press("sticker", rest: 3)
        shot("chat-4-sticker", wide: 402)
        beside()
        shot("chat-5-sticker-away", wide: 402)
        nothingLeft("a sticker")
        press("back", rest: 2)
        check("back shows the list", page()?.places["mira"] != nil, page()?.view ?? "")
        nothingLeft("back")

        // Now there is a chat to go forward to.
        swipe("Ada", 100)
        check("a swipe works after coming back from a chat", (80...96).contains(chat("Ada")?.at ?? 0), "\(String(describing: chat("Ada"))) \(page()?.view ?? "")")
        shot("swipe-5-after-chat")
        if (chat("Ada")?.at ?? 0) > 0 { press("rowada") }

        for name in ["Tom", "Weekend trip"] {
            _ = intoView(name)
            press(name == "Tom" ? "rowtom" : "rowweekend", rest: 3)
            shot("other-\(name.prefix(3))")
            thereAndBack(name)
            press("back", rest: 2)
        }

        press("tab4")
        reach("setappearance", in: "settingsbox")
        press("setappearance")
        reach("saturation", in: "settingsbox")
        if let place = page()?.places["saturation"] {
            at(place[0], place[1]).press(forDuration: 0.05, thenDragTo: at(40, place[1]), withVelocity: 300, thenHoldForDuration: 0.2)
            sleep(1)
            shot("color-1-less", wide: 402)
            press("saturationreset")
            check("reset puts it back", page()?.places["saturationreset"] == nil)
        }
        press("settingsback")
        press("messages")
        check("no movement of the list is left", page()?.places["mira"] != nil, page()?.view ?? "")
    }
}
