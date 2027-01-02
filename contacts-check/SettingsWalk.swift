import XCTest

/// Temporary: the new settings on a simulated iPhone, every page to its end, and "Edit" in the menu of a message.
class SettingsWalk: ContactsWalk {
    let pages = [("setprofile", "Profile"), ("setaccount", "Account"), ("setprivacy", "Privacy"), ("setappearance", "Appearance"),
                 ("setchats", "Chats"), ("setnotifications", "Notifications"), ("setlanguage", "Language"), ("setapp", "App and updates")]

    /// Moves the settings by a finger, up by `far`.
    func pull(_ far: CGFloat = 80) {
        guard let middle = page()?.places["settingsbox"] else { return }
        at(middle[0], middle[1] + far).press(forDuration: 0.05, thenDragTo: at(middle[0], middle[1] - far), withVelocity: .slow, thenHoldForDuration: 0.2)
    }

    func toEnd(_ what: String) {
        var pulls = 0
        for _ in 0..<60 {
            usleep(800_000)
            guard let page = page(), isFresh(page) else { continue }
            if page.bars.left <= 1 { return say("   \(what) is at its end after \(pulls) pulls") }
            if page.places["settingsbox"] == nil || pulls > 14 { break }
            pull()
            pulls += 1
        }
        check("\(what) can be pulled to its end", false, "\(page()?.places.keys.sorted() ?? [])")
    }

    func toStart() {
        for _ in 0..<4 {
            usleep(700_000)
            if page()?.places["setprofile"] != nil { return }
            pull(-100)
        }
    }

    /// Nothing may lie on the line at the bottom of the screen, or behind the menu bar.
    func ends(_ what: String) {
        toEnd(what)
        guard let bars = page()?.bars else { return check("\(what) tells where it ends", false) }
        if let rows = bars.rows, let bar = bars.barfrom { check("\(what): the last row ends above the menu bar", rows <= bar, "\(rows), the bar from \(bar)") }
        if let end = bars.edges["settings"] { check("\(what): ends above the phone's line", end <= bars.inner - bars.safe[2], "\(end) of \(bars.inner), \(bars.safe[2]) at the bottom are the phone's") }
        say("   \(what): \(bars)")
        shot("s-\(what)")
    }

    func typing(_ name: String, _ words: String) {
        if name != "settingssearch" { reach(name, in: "settingsbox") }
        press(name, rest: 3)
        sees("\(name) is above the keyboard", "in full view", 6)
        check("\(name): the keyboard is up", app.keyboards.firstMatch.exists)
        write(words)
        check("\(name): the page stands at the top", page()?.bars.scrolled == 0, "\(page()?.bars.scrolled ?? -1)")
        shot("k-\(name)")
        say("   keyboard from \(app.keyboards.firstMatch.frame.minY), page \(page()?.height ?? 0) high: \(page()?.view ?? "")")
    }

    func testSettings() {
        app.launch()
        check("starts", wait(for: "mira"))
        sleep(6)
        let allow = XCUIApplication(bundleIdentifier: "com.apple.springboard").buttons["Allow"]
        if allow.exists { allow.tap(); sleep(2) }

        press("tab4")
        sees("the settings open", "settings: Settings")
        shot("s-00-list")
        ends("01-list-end")
        check("Sign out can be pressed", page()?.places["setsignout"] != nil)
        for (nr, (row, title)) in pages.enumerated() {
            if row == "setprofile" { toStart() } else { reach(row, in: "settingsbox") }
            press(row)
            sees("the page \(title) opens", "settings: \(title)")
            if (page()?.bars.left ?? 0) > 1 { shot("s-1\(nr)-\(row)") }
            ends("1\(nr)-\(row)-end")
            press("settingsback") // swiping in from the edge only works on real iPhones
            sees("the arrow leads from \(title) to the list", "settings: Settings")
        }

        toStart()
        press("setprofile")
        typing("setname", "1")
        typing("setabout", "Hello")
        typing("setemail", "a")
        reach("setsave", in: "settingsbox")
        shot("k-save")
        press("settingsback")
        sees("the arrow leads to the list", "settings: Settings")
        press("setaccount")
        typing("setpassword", "secret")
        reach("setsave", in: "settingsbox")
        press("settingsback")
        typing("settingssearch", "dark")
        press("settingsfound")
        sees("what was found opens its page", "settings: Appearance")
        shot("s-30-found")
        press("appdark", rest: 3)
        shot("s-31-dark")
        press("settingsback")
        shot("s-32-dark-list")
        press("contacts")
        sees("a tab of the menu bar closes the settings", "settings:", gone: true)
        press("tab4")
        reach("setappearance", in: "settingsbox")
        press("setappearance")
        press("appauto", rest: 3)
        press("settingsback")
        press("messages")
        sees("the chats are back", "settings:", gone: true)

        press("mira", rest: 3)
        press("composer", rest: 3)
        app.typeText("Good evening")
        press("send", rest: 5)
        press("back", rest: 3) // puts the keyboard away
        press("mira", rest: 3)
        press("ownbubble")
        shot("m-1-own-message")
        press("moreopen")
        check("an own message can be edited in its menu", page()?.places["edit"] != nil, "\(page()?.places.keys.sorted() ?? [])")
        shot("m-2-own-menu")
        press("edit", rest: 4)
        check("the keyboard comes up", app.keyboards.firstMatch.exists)
        shot("m-3-editing")
        app.typeText(" to you")
        shot("m-4-typed")
        press("send", rest: 3)
        press("back", rest: 3)
        press("mira", rest: 3)
        shot("m-4-edited")
        press("theirbubble")
        press("moreopen")
        check("somebody else's message has the menu", page()?.places["answer"] != nil)
        check("without Edit", page()?.places["edit"] == nil)
        shot("m-5-their-menu")
    }
}
