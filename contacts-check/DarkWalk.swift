import XCTest

/// Temporary: the iPhone app in the dark, by the phone and by its own setting, and the emojis at a tap.
final class DarkWalk: ContactsWalk {
    /// The phone itself. Only the Mac around it can change that, see iphone.sh.
    func turn(_ look: String) {
        try? look.write(toFile: "/tmp/phone-look", atomically: true, encoding: .utf8)
        sleep(6)
    }

    func start(_ picture: String) {
        app.terminate()
        sleep(1)
        app.launch()
        shot(picture)
        check("starts", wait(for: "mira"))
        sleep(4)
    }

    func testDark() {
        turn("light")
        app.launch()
        check("starts", wait(for: "mira"))
        sleep(6)
        let allow = XCUIApplication(bundleIdentifier: "com.apple.springboard").buttons["Allow"]
        if allow.exists { allow.tap(); sleep(2) }
        shot("d01-light")
        turn("dark")
        shot("d02-dark-while-open")
        press("mira", rest: 3)
        press("bubble")
        check("the emojis are there at a tap", page()?.places["reaction"] != nil, "\(page()?.places.keys.sorted() ?? [])")
        shot("d03-emojis")
        press("reaction")
        press("composer", rest: 3)
        app.typeText("Good evening")
        sleep(1)
        shot("d04-keyboard")
        press("send", rest: 1)
        press("bubble")
        shot("d05-own-message")
        press("smiley", rest: 3)
        shot("d06-picker")
        press("smiley", rest: 3)
        press("back", rest: 3)
        press("tab4", rest: 3)
        shot("d07-settings")
        turn("light")
        shot("d08-phone-light")
        press("setappearance")
        press("appdark", rest: 3)
        shot("d09-app-dark")
        press("settingsback")
        press("messages")
        press("mira", rest: 3)
        press("composer", rest: 3)
        shot("d10-app-dark-keyboard")
        press("back", rest: 3)
        start("d11-just-started")
        shot("d12-started")
        press("mira", rest: 3)
        press("video", rest: 5)
        shot("d13-call")
        press("endcall", rest: 3)
        shot("d14-after-the-call")
        press("back", rest: 3)
        turn("dark")
        press("tab4", rest: 3)
        press("setappearance")
        press("applight", rest: 3)
        shot("d15-app-light")
        start("d16-just-started")
        shot("d17-started-light")
        press("tab4", rest: 3)
        press("setappearance")
        press("appauto", rest: 3)
        shot("d18-automatic-on-dark")
        turn("light")
        shot("d19-both-light")
    }
}
