import XCTest

/// Temporary: what moves while lines are put into the message box.
final class KeyboardLinesWalk: SwipeWalk {
    func testLines() {
        app.launch()
        check("starts", wait(for: "mira"))
        press("mira", rest: 3)
        press("composer", rest: 3)
        app.typeText("One")
        sleep(1)
        film("lines") {
            for word in ["Two", "Three", "Four", "Five", "Six"] { app.typeText("\n"); sleep(1); app.typeText(word); sleep(1) }
        }
        shot("lines")
        film("away") {
            for _ in 1...24 { app.typeText(XCUIKeyboardKey.delete.rawValue); usleep(150_000) }
        }
        shot("away")
        film("long") { app.typeText("This is a longer sentence that goes on and on until it needs a second and a third line") }
        film("send") { press("send", rest: 3) }
        shot("sent")
        app.typeText("One")
        for round in 1...2 {
            if let box = page()?.places["composer"] { film("high-\(round)") { at(app.frame.width - 32, box[1]).tap(); sleep(2) } }
            shot("high-\(round)")
            app.typeText("\nMore")
            film("low-\(round)") { at(app.frame.width - 32, 95).tap(); sleep(2) }
            shot("low-\(round)")
        }
        say("the end")
    }
}
