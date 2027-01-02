import XCTest

/// Temporary: what is to be seen where the keyboard was, while it leaves: for the emoji menu, for a tap beside the
/// messages, and when the chat itself is left. Everything is filmed; the diary's "seen" lines tell what the page did.
final class KeyboardWalk: SwipeWalk {
    func keyboard() {
        press("composer", rest: 3)
        say("   message box with the keyboard at \(page()?.places["composer"] ?? [])")
    }

    /// Only the ways out of a chat, for when the rest has been seen.
    func testLeaving() {
        app.launch()
        check("starts", wait(for: "mira"))
        press("mira", rest: 3)
        for round in 1...3 {
            keyboard()
            film("back-\(round)") { press("back", rest: 3) }
            check("\(round): the list is there", page()?.places["mira"] != nil, "\(page()?.places.keys.sorted() ?? [])")
            shot("back-\(round)")
            press("mira", rest: 3)
        }
        for round in 1...2 {
            if round == 1 { keyboard() }
            film("leave-\(round)") { ask("leave"); sleep(2) }
            check("\(round): the step back shows the list", page()?.places["mira"] != nil, "\(page()?.places.keys.sorted() ?? [])")
            shot("leave-\(round)")
            press("mira", rest: 3)
        }
        film("back-without-keyboard") { press("back", rest: 3) }
        // The found chat lies half under the keyboard, so remember where it is and tap on its upper half.
        let found = page()?.places["mira"] ?? [199, 500]
        press("search", rest: 3)
        app.typeText("Mir")
        sleep(2)
        shot("search")
        film("search") { at(found[0], found[1] - 25).tap(); sleep(3) }
        check("the chat is open", page()?.places["composer"] != nil, "\(page()?.places.keys.sorted() ?? [])")
        shot("search-chat")
        say("the end")
    }

    func testKeyboard() {
        film("start") { app.launch(); _ = wait(for: "mira") }
        check("starts", wait(for: "mira"))
        press("mira", rest: 3)

        let before = stands()

        // The first time the menu is drawn anew, the second time it is there already.
        for round in 1...2 {
            film("comes-\(round)") { keyboard() }
            film("smiley-\(round)") {
                press("smiley", rest: 3)
            }
            check("\(round): the emojis are there", page()?.places["emojis"] != nil, "\(page()?.places.keys.sorted() ?? [])")
            shot("smiley-\(round)")
            film("keyboard-again-\(round)") {
                press("smiley", rest: 3)
            }
            check("\(round): the keyboard is there, the emojis are away", page()?.places["emojis"] == nil && page()?.places["composer"] != nil, "\(page()?.places.keys.sorted() ?? [])")
            shot("keyboard-again-\(round)")
            film("beside-\(round)") {
                beside()
                sleep(1)
            }
            check("\(round): neither of them is there", page()?.places["emojis"] == nil && page()?.places["composer"] != nil, "\(page()?.places.keys.sorted() ?? [])")
            same("\(round): keyboard, menu, keyboard, neither", before)
            shot("beside-\(round)")
        }

        // The menu closes without the keyboard.
        keyboard()
        press("smiley", rest: 3)
        film("menu-away") { beside() }
        same("keyboard, menu, neither", before)
        shot("menu-away")

        // Written and sent, the keyboard stays.
        keyboard()
        app.typeText("Hello")
        press("send", rest: 3)
        say("   message box after sending at \(page()?.places["composer"] ?? [])")
        shot("sent")

        // Leaving the chat with the keyboard up. The third and fourth time in other ways (watch.js).
        for (round, other) in ["", "", "noselection", "fixed"].enumerated() {
            if !other.isEmpty { ask("try \(other)") }
            film("back-\(round + 1)") { press("back", rest: 3) }
            check("\(round + 1): the list is there", page()?.places["mira"] != nil, "\(page()?.places.keys.sorted() ?? [])")
            shot("back-\(round + 1)")
            if !other.isEmpty { ask("try none") }
            press("mira", rest: 3)
            keyboard()
        }

        // What a swipe from the left edge does to the page.
        for round in 1...2 {
            film("leave-\(round)") { ask("leave"); sleep(2) }
            check("\(round): the step back shows the list", page()?.places["mira"] != nil, "\(page()?.places.keys.sorted() ?? [])")
            shot("leave-\(round)")
            press("mira", rest: 3)
            if round == 1 { keyboard() }
        }
        film("back-without-keyboard") { press("back", rest: 3) }

        // Into a chat from the search, where the keyboard is up as well and covers half of the chat found.
        press("search", rest: 3)
        app.typeText("Mir")
        sleep(2)
        shot("search")
        if let row = chat("Mira")?.row {
            film("search") { at(row[0] + 90, row[1] + 16).tap(); sleep(3) }
        }
        check("the chat is open", page()?.places["composer"] != nil, "\(page()?.places.keys.sorted() ?? [])")
        shot("search-chat")
        press("back", rest: 3)

        // A field in the settings.
        press("tab4", rest: 3)
        shot("settings")
        say("the end")
    }
}
