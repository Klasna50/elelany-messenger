import XCTest

/// Temporary: what is to be seen where the keyboard was, while it leaves: for the emoji menu, for a tap beside the
/// messages, and when the chat itself is left. Everything is filmed; the diary's "seen" lines tell what the page did.
final class KeyboardWalk: SwipeWalk {
    func keyboard() {
        press("composer", rest: 3)
        say("   message box with the keyboard at \(page()?.places["composer"] ?? [])")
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

        // Leaving the chat with the keyboard up.
        for round in 1...2 {
            film("back-\(round)") {
                press("back", rest: 3)
            }
            check("\(round): the list is there", page()?.places["mira"] != nil, "\(page()?.places.keys.sorted() ?? [])")
            shot("back-\(round)")
            press("mira", rest: 3)
            keyboard()
        }
        press("back", rest: 3)

        // A field in the settings.
        press("tab4", rest: 3)
        shot("settings")
        say("the end")
    }
}
