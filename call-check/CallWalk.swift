import XCTest

/// Temporary: a made-up voice call on a simulated iPhone.
final class CallWalk: XCTestCase {
    struct Page: Decodable { let time: Double; let places: [String: [CGFloat]]; let line: String; let screen: String; let connection: String?; let sound: Double; let visible: String }
    let app = XCUIApplication(bundleIdentifier: "com.elelany.messenger")
    func say(_ text: String) { print("STEP \(Date()) \(text)") }
    func check(_ what: String, _ holds: Bool) { say("\(holds ? "ok  " : "FAIL") \(what) \(brief())") }
    func page() -> Page? { (try? Data(contentsOf: URL(fileURLWithPath: "/tmp/where-4173.json"))).flatMap { try? JSONDecoder().decode(Page.self, from: $0) } }
    func age() -> Double { Date().timeIntervalSince1970 - (page()?.time ?? 0) / 1000 }
    func brief() -> String { guard let p = page() else { return "no page" }; return "[\(p.screen)] \(p.line) \(p.connection ?? "-") sound \(p.sound) \(p.visible) told \(Int(age())) s ago, buttons \(p.places.keys.sorted().prefix(12))" }
    func shot(_ name: String) {
        let image = XCUIScreen.main.screenshot().image, size = CGSize(width: 300, height: 300 * image.size.height / image.size.width)
        let format = UIGraphicsImageRendererFormat(); format.scale = 1
        try? UIGraphicsImageRenderer(size: size, format: format).jpegData(withCompressionQuality: 0.6) { _ in image.draw(in: CGRect(origin: .zero, size: size)) }.write(to: URL(fileURLWithPath: "/tmp/shots/\(name).jpg"))
    }
    func until(_ what: String, _ seconds: Int, _ test: () -> Bool) { for _ in 0..<seconds * 2 { if test() { return check(what, true) }; usleep(500_000) }; check(what, false) }
    func press(_ name: String) {
        for _ in 0..<20 { if let place = page()?.places.first(where: { $0.key.hasPrefix(name) })?.value, age() < 2 { app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: place[0], dy: place[1])).tap(); sleep(2); return }; usleep(500_000) }
        check("press \(name)", false)
    }
    func testCall() {
        continueAfterFailure = true
        app.launch()
        until("the page is there", 90) { self.age() < 2 && self.page()?.places.keys.contains { $0.hasPrefix("Mira") } == true }
        sleep(2); press("Mira"); press("Voice call"); sleep(3)
        let ask = XCUIApplication(bundleIdentifier: "com.apple.springboard").alerts.buttons["Allow"]; if ask.exists { ask.tap() }
        shot("i1-calling")
        until("the call stands", 40) { self.page()?.connection == "connected" }
        sleep(4); shot("i2-talking"); say(brief())
        let before = page()?.sound ?? 0
        XCUIDevice.shared.press(.home); sleep(2); shot("i3-home"); sleep(50)
        check("goes on after 50 s in the background, \(before) -> \(page()?.sound ?? 0)", age() < 5 && (page()?.sound ?? 0) > before + 500)
        app.activate(); sleep(3); say("back: \(before) became \(page()?.sound ?? 0)"); shot("i4-back"); let back = page()?.sound ?? 0; sleep(3); check("sound after coming back", (page()?.sound ?? 0) > back + 50); check("still connected", page()?.connection == "connected")
        press("Make the call small"); shot("i5-small"); press("Back to the call"); press("End call"); shot("i6-ended"); check("ended", page()?.screen == "")
    }
}
