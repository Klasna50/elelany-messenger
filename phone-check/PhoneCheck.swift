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
        say("picture \(name), Send button at \(sendButton(in: image).map { "\($0)" } ?? "none")")
    }

    /// The middle of the orange Send button, which tells how high the message box is.
    func sendButton(in picture: UIImage? = nil) -> CGFloat? {
        guard let image = (picture ?? XCUIScreen.main.screenshot().image).cgImage else { return nil }
        let height = Int(size.height)
        var pixels = [UInt8](repeating: 0, count: height * 4)
        let context = CGContext(data: &pixels, width: 1, height: height, bitsPerComponent: 8, bytesPerRow: 4,
                                space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)
        context?.draw(image, in: CGRect(x: 25 - size.width, y: 0, width: size.width, height: size.height))
        let orange = (0..<height).filter { pixels[$0 * 4] > 230 && (150...210).contains(pixels[$0 * 4 + 1]) && (80...150).contains(pixels[$0 * 4 + 2]) }
        guard let first = orange.first, let last = orange.last, (25...70).contains(last - first) else { return nil }
        return CGFloat(first + last) / 2
    }

    /// Below zero counts from the right or the bottom edge.
    func at(_ x: CGFloat, _ y: CGFloat) -> XCUICoordinate {
        app.coordinate(withNormalizedOffset: .zero)
            .withOffset(CGVector(dx: x < 0 ? size.width + x : x, dy: y < 0 ? size.height + y : y))
    }

    func tap(_ x: CGFloat, _ y: CGFloat, _ name: String, atOnce: Bool = false) {
        at(x, y).tap()
        if atOnce { shot("\(name)-at-once") }
        sleep(2)
        shot(name)
    }

    enum Way: String, CaseIterable { case edge, press }

    func swipe(_ way: Way, back: Bool, _ name: String) {
        let width = size.width
        func place(_ distance: CGFloat) -> XCUICoordinate { at(back ? distance : width - distance, 420) }
        switch way {
        case .edge: place(0).press(forDuration: 0, thenDragTo: place(330), withVelocity: XCUIGestureVelocity(rawValue: 600), thenHoldForDuration: 0)
        case .press: place(1).press(forDuration: 0.05, thenDragTo: place(330))
        }
        sleep(2)
        shot(name)
    }

    func test1Menus() {
        app.launch()
        sleep(16)
        shot("1-01-list")
        tap(-47, 507, "1-02-menu")
        tap(60, 702, "1-03-tap-on-another-chat")
        tap(180, 508, "1-04-chat")
        swipe(.edge, back: true, "1-05-back-edge")
        swipe(.edge, back: false, "1-06-forward-edge")
        swipe(.press, back: true, "1-07-back-press")
        tap(-86, -53, "1-08-settings")
        tap(30, -30, "1-09-settings-closed")
    }

    func test2Panel() {
        app.launch()
        sleep(12)
        tap(180, 508, "2-01-chat")
        let smiley: CGFloat = 124
        // Sliding in and out without the keyboard.
        guard let low = sendButton() else { return XCTFail("no Send button") }
        tap(smiley, low, "2-02-panel", atOnce: true)
        tap(200, 200, "2-03-tap-in-the-chat", atOnce: true)
        // The keyboard and the panel change places.
        tap(180, low - 50, "2-04-keyboard", atOnce: true)
        let keyboard = app.keyboards.firstMatch
        say("keyboard \(keyboard.exists ? "\(keyboard.frame)" : "none") on \(size)")
        if keyboard.exists { app.typeText("Hello ") }
        shot("2-05-typed")
        guard let high = sendButton() else { return XCTFail("no Send button above the keyboard") }
        tap(smiley, high, "2-06-panel-for-keyboard", atOnce: true)
        tap(200, (sendButton() ?? high) + 125, "2-07-emoji")
        tap(smiley, sendButton() ?? high, "2-08-keyboard-for-panel", atOnce: true)
        if keyboard.exists { app.typeText("!") }
        shot("2-09-typed-behind-the-emoji")
        tap(smiley, sendButton() ?? high, "2-10-panel-again")
        tap(-30, sendButton() ?? high, "2-11-sent")
        // Stickers.
        tap(190, -39, "2-12-stickers")
        at(150, (sendButton() ?? high) + 200).press(forDuration: 0.9)
        shot("2-13-held")
        tap(150, (sendButton() ?? high) + 290, "2-14-sticker-sent")
        // Animated emojis, and the search there.
        at(280, -39).tap()
        sleep(5)
        shot("2-15-animated")
        tap(150, (sendButton() ?? high) + 200, "2-16-animated-emoji")
        tap(28, -39, "2-17-search", atOnce: true)
        if keyboard.exists { app.typeText("heart") }
        sleep(3)
        shot("2-18-found")
        tap(150, (sendButton() ?? high) + 130, "2-19-picked")
        tap(-40, (sendButton() ?? high) + 50, "2-20-search-over", atOnce: true)
        tap(200, 200, "2-21-closed")
    }

    func test3Photo() {
        app.launch()
        sleep(12)
        tap(180, 606, "3-01-group")
        for (index, way) in Way.allCases.enumerated() {
            tap(150, -566, "3-\(10 + index * 2)-one-tap-photo")
            swipe(way, back: true, "3-\(11 + index * 2)-back-\(way.rawValue)")
        }
        tap(150, -566, "3-20-one-tap-photo")
        tap(-30, 90, "3-21-menu")
        tap(200, 450, "3-22-tap-on-the-photo")
    }
}
