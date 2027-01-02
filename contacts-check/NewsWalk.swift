import XCTest

/// Temporary: what is new in 1.1.62 to 1.1.64 on a simulated iPhone: bold names, films with a picture, nine languages.
final class NewsWalk: ContactsWalk {
    struct Told: Decodable { let time: Double; let news: News }
    struct News: Decodable {
        let lang: String
        let tabs: [String]
        let listname: String
        let openname: String
        let films: [String]
        let playing: Double
        let cut: [String]
        let wide: Bool
    }

    func news() -> News? {
        guard let data = try? Data(contentsOf: URL(fileURLWithPath: "/tmp/where-4173.json")) else { return nil }
        return (try? JSONDecoder().decode(Told.self, from: data))?.news
    }

    func brief() -> String {
        guard let n = news() else { return "nothing told" }
        return "\(n.lang) \(n.tabs) names \(n.listname) / \(n.openname) films \(n.films) playing \(n.playing) cut \(n.cut)\(n.wide ? " WIDER THAN THE SCREEN" : "")"
    }

    func until(_ what: String, _ seconds: Double = 15, _ test: (News) -> Bool) {
        let began = Date()
        while Date().timeIntervalSince(began) < seconds {
            if let n = news(), test(n) { return check("\(what) after \(String(format: "%.1f", Date().timeIntervalSince(began))) s", true) }
            usleep(300_000)
        }
        check(what, false, brief())
    }

    func ask(_ text: String) { try? text.write(toFile: "/tmp/todo", atomically: true, encoding: .utf8) }

    /// What the phone itself shows, for a walk that has lost its way.
    func tree(_ what: String) {
        say("--- \(what)")
        for line in app.debugDescription.split(separator: "\n") where line.contains("Button") || line.contains("Image") || line.contains("NavigationBar") || line.contains("Cell") {
            say("  " + line.trimmingCharacters(in: .whitespaces).prefix(190))
        }
    }

    /// A film out of the phone's own library, the way a person sends one.
    func sendFromLibrary() {
        press("attach")
        let library = app.buttons["Photo Library"]
        guard library.waitForExistence(timeout: 8) else { tree("no menu"); return check("the phone asks where the film is", false) }
        shot("n03-menu")
        library.tap()
        let films = app.images.matching(NSPredicate(format: "label CONTAINS[c] 'video'"))
        if films.firstMatch.waitForExistence(timeout: 25) {
            sleep(1)
            shot("n04-library")
            say("   in the library: \(films.firstMatch.label)")
            films.firstMatch.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
        } else {
            shot("n04-library")
            tree("no film in the library")
            return check("the film is in the phone's library", false)
        }
        sleep(1)
        shot("n05-chosen")
        for name in ["Add", "Done", "Choose", "Confirm", "Select"] {
            let button = app.buttons[name]
            if button.exists { say("   pressing \(name)"); button.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap(); return }
        }
        tree("nothing to press after choosing")
    }

    /// Films that came without a picture, as other phones make them.
    func testFilms() {
        app.launch()
        check("starts", wait(for: "mira"))
        sleep(6)
        let allow = XCUIApplication(bundleIdentifier: "com.apple.springboard").buttons["Allow"]
        if allow.exists { allow.tap(); sleep(2) }
        press("mira", rest: 3)
        for name in ["android.mp4", "androidnew.mp4", "film.mp4", "film.mov"] {
            let before = news()?.films.count ?? 0
            ask("old \(name)")
            until("\(name) gets a picture", 25) { $0.films.count > before && $0.films.last?.contains(" picture ") == true }
            sleep(2)
            shot("f-\(name)")
            press("film", rest: 3)
            until("\(name) plays") { $0.playing > 0.3 }
            shot("f-\(name)-open")
            press("viewerback")
        }
        say("   \(brief())")
    }

    func testNews() {
        app.launch()
        check("starts", wait(for: "mira"))
        sleep(6)
        let allow = XCUIApplication(bundleIdentifier: "com.apple.springboard").buttons["Allow"]
        if allow.exists { allow.tap(); sleep(2) }
        shot("n01-list")
        until("names in the list are 16 px and bold") { $0.listname == "16px 700" }

        press("mira", rest: 3)
        until("the name of the open chat is 18 px and bold") { $0.openname == "18px 700" }
        shot("n02-chat")

        sendFromLibrary()
        until("the film that was sent has a picture", 40) { $0.films.first?.contains(" picture ") == true }
        shot("n06-sending")
        sleep(4)
        say("   \(brief())")
        shot("n07-sent")
        let before = news()?.films.count ?? 0

        ask("old film.mp4")
        until("a film that came without a picture gets one", 25) { $0.films.count > before && $0.films.last?.contains(" picture ") == true }
        sleep(2)
        say("   \(brief())")
        shot("n08-old")
        ask("old film.mov")
        until("one in the iPhone's own format as well", 25) { $0.films.count > before + 1 && $0.films.last?.contains(" picture ") == true }
        sleep(2)
        say("   \(brief())")
        shot("n09-old-mov")

        press("film", rest: 3)
        until("a tap opens the film") { $0.playing >= 0 }
        shot("n10-viewer")
        press("play", rest: 2)
        until("it plays") { $0.playing > 0.3 }
        shot("n11-playing")
        press("viewerback")
        press("back")

        press("tab4", rest: 3)
        shot("n12-settings")
        for (language, code) in [("de", "de"), ("nl", "nl"), ("es", "es"), ("it", "it"), ("ko", "ko"), ("ja", "ja"), ("zh-Hans", "zh-Hans"), ("tr", "tr")] {
            press("lang-\(language)", rest: 1)
            until("\(language) can be chosen") { $0.lang == code }
            say("   \(brief())")
            if ["de", "ja", "tr"].contains(language) { shot("n13-settings-\(language)") }
            if language == "de" {
                press("closesettings")
                shot("n14-list-de")
                say("   \(brief())")
                press("mira", rest: 3)
                shot("n15-chat-de")
                app.terminate()
                app.launch()
                _ = wait(for: "mira")
                sleep(3)
                until("still German after a new start") { $0.lang == "de" }
                press("tab4", rest: 2)
            }
        }
        press("closesettings")
        shot("n16-list-tr")
        press("tab2")
        shot("n17-calls-tr")
        say("   \(brief())")
        press("tab3")
        shot("n18-contacts-tr")
        say("   \(brief())")
        press("tab1")
        press("pencil", rest: 3)
        shot("n19-own-profile-tr")
        say("   \(brief())")
        at(app.frame.width - 6, 300).tap()
        sleep(1)
        press("tab4", rest: 2)
        press("lang-en", rest: 1)
        until("English again") { $0.lang == "en" }
        press("closesettings")
        shot("n20-list-again")
    }
}
