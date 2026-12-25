import XCTest

/// Temporary: walks through the app on a simulated iPhone, with made-up chats, and takes pictures.
/// It taps on places instead of looking elements up, because reading a web page's elements is slow.
final class PhoneCheck: XCTestCase {
    var app = XCUIApplication(bundleIdentifier: "com.elelany.messenger")
    var size = CGSize.zero

    override func setUp() {
        continueAfterFailure = true
        size = XCUIScreen.main.screenshot().image.size
    }

    func say(_ text: String) { print("STEP \(Date()) \(text)") }

    func shot(_ name: String) {
        let image = XCUIScreen.main.screenshot().image
        let small = CGSize(width: 300, height: 300 * image.size.height / image.size.width)
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        let jpeg = UIGraphicsImageRenderer(size: small, format: format).jpegData(withCompressionQuality: 0.55) { _ in
            image.draw(in: CGRect(origin: .zero, size: small))
        }
        try? jpeg.write(to: URL(fileURLWithPath: "/tmp/shots/\(name).jpg"))
        say("picture \(name)")
    }

    /// Below zero counts from the right or the bottom edge.
    func at(_ x: CGFloat, _ y: CGFloat) -> XCUICoordinate {
        app.coordinate(withNormalizedOffset: .zero)
            .withOffset(CGVector(dx: x < 0 ? size.width + x : x, dy: y < 0 ? size.height + y : y))
    }

    func tap(_ x: CGFloat, _ y: CGFloat, _ name: String) {
        at(x, y).tap()
        sleep(2)
        shot(name)
    }

    enum Way: String, CaseIterable { case press, edge, fast, slow }

    func swipe(_ way: Way, back: Bool, _ name: String) {
        let width = size.width
        func place(_ distance: CGFloat) -> XCUICoordinate { at(back ? distance : width - distance, 420) }
        switch way {
        case .press: place(1).press(forDuration: 0.05, thenDragTo: place(330))
        case .edge: place(0).press(forDuration: 0, thenDragTo: place(330), withVelocity: XCUIGestureVelocity(rawValue: 600), thenHoldForDuration: 0)
        case .fast: place(3).press(forDuration: 0, thenDragTo: place(330), withVelocity: .fast, thenHoldForDuration: 0)
        case .slow: place(0.5).press(forDuration: 0, thenDragTo: place(330), withVelocity: XCUIGestureVelocity(rawValue: 200), thenHoldForDuration: 0)
        }
        sleep(2)
        shot(name)
    }

    func test0Reference() {
        app = XCUIApplication(bundleIdentifier: "com.elelany.reference")
        for host in ["uikit", "swiftui"] {
            app.launchArguments = [host]
            app.launch()
            sleep(8)
            for _ in 1...5 {
                at(200, -150).tap()
                sleep(1)
            }
            shot("0-\(host)-0-five-taps")
            for (index, way) in Way.allCases.enumerated() { swipe(way, back: true, "0-\(host)-\(index + 1)-back-\(way.rawValue)") }
            swipe(.edge, back: false, "0-\(host)-5-forward-edge")
        }
    }

    func test1Chat() {
        app.launch()
        sleep(15)
        shot("1-01-list")
        tap(180, 508, "1-02-one-tap-chat")
        tap(180, -114, "1-03-keyboard")
        let keyboard = app.keyboards.firstMatch
        say("keyboard \(keyboard.exists ? "\(keyboard.frame)" : "none") on \(size)")
        if keyboard.exists {
            app.typeText("Hello")
            sleep(1)
            shot("1-04-typed")
        }
        for (index, way) in Way.allCases.enumerated() {
            swipe(way, back: true, "1-\(10 + index * 2)-back-\(way.rawValue)")
            swipe(way, back: false, "1-\(11 + index * 2)-forward-\(way.rawValue)")
        }
        swipe(.edge, back: true, "1-20-list")
        tap(201, -53, "1-21-calls")
        tap(-86, -53, "1-22-settings")
    }

    func test2Photo() {
        app.launch()
        sleep(10)
        tap(180, 606, "2-01-group")
        for (index, way) in Way.allCases.enumerated() {
            tap(150, -566, "2-\(10 + index * 2)-one-tap-photo")
            swipe(way, back: true, "2-\(11 + index * 2)-back-\(way.rawValue)")
        }
    }
}
