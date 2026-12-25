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

    func shot(_ name: String, wide: CGFloat = 300) {
        let image = XCUIScreen.main.screenshot().image
        let small = CGSize(width: wide, height: wide * image.size.height / image.size.width)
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
        let isOrange = { (y: Int) in pixels[y * 4] > 230 && (150...210).contains(pixels[y * 4 + 1]) && (80...150).contains(pixels[y * 4 + 2]) }
        var y = height - 1
        while y > 0 {
            guard isOrange(y) else { y -= 1; continue }
            let last = y
            while y > 0, isOrange(y) || isOrange(max(0, y - 1)) || isOrange(max(0, y - 2)) { y -= 1 }
            if (38...60).contains(last - y) { return CGFloat(last + y) / 2 }
        }
        return nil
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

    func diary(_ name: String) {
        at(140, 90).tap()
        usleep(700_000)
        shot(name, wide: 804)
        sleep(5)
    }

    func test1Menus() {
        app.launch()
        sleep(16)
        shot("1-01-list")
        tap(-47, 507, "1-02-menu")
        tap(60, 702, "1-03-tap-on-another-chat")
        tap(-86, -53, "1-04-settings")
        tap(30, -30, "1-05-settings-closed")
        tap(180, 508, "1-06-chat")
        tap(20, 90, "1-07-back")
    }

    func test2Panel() {
        app.launch()
        sleep(12)
        at(180, 508).tap()
        sleep(3)
        let smiley: CGFloat = 124
        let keyboard = app.keyboards.firstMatch
        guard let low = sendButton() else { return XCTFail("no Send button") }
        tap(smiley, low, "2-02-panel")
        tap(200, 200, "2-03-tap-in-the-chat")
        tap(180, low - 50, "2-04-keyboard", atOnce: true)
        if keyboard.exists { app.typeText("Hello ") }
        sleep(1)
        let high = sendButton() ?? 510
        say("Send above the keyboard at \(high)")
        tap(smiley, high, "2-06-panel-for-keyboard")
        tap(200, high + 125, "2-07-emoji")
        tap(smiley, high, "2-08-keyboard-for-panel", atOnce: true)
        if keyboard.exists { app.typeText("!") }
        tap(smiley, high, "2-10-panel-again")
        diary("2-diary-1")
        // The tap on the name closed the panel.
        at(smiley, low).tap()
        sleep(2)
        tap(-30, high, "2-11-sent")
        sleep(3)
        tap(190, -39, "2-12-stickers")
        at(150, high + 200).press(forDuration: 0.9)
        shot("2-13-held")
        tap(150, high + 290, "2-14-sticker-sent")
        sleep(3)
        tap(smiley, high, "2-15-keyboard-again")
        tap(smiley, high, "2-16-panel-again")
        diary("2-diary-2")
        at(smiley, low).tap()
        sleep(2)
        at(280, -39).tap()
        sleep(4)
        tap(28, -39, "2-17-search", atOnce: true)
        if keyboard.exists { app.typeText("heart") }
        sleep(2)
        shot("2-18-found")
        tap(-40, high - 176 + 50, "2-20-search-over", atOnce: true)
        diary("2-diary-3")
    }

    func test3KeyboardStays() {
        app.launch()
        sleep(12)
        at(180, 508).tap()
        sleep(3)
        at(180, (sendButton() ?? 811) - 50).tap()
        sleep(2)
        let keyboard = app.keyboards.firstMatch
        for (index, text) in ["One", "Two"].enumerated() {
            app.typeText(text)
            tap(-30, sendButton() ?? 510, "3-0\(index + 1)-sent-\(text)", atOnce: true)
            say("keyboard after sending \(text): \(keyboard.exists ? "\(keyboard.frame)" : "GONE")")
        }
        sleep(3)
        // The phone corrects this word by itself. The correction must not land in the empty box.
        if keyboard.exists { app.typeText("I will recieve") }
        shot("3-03-misspelled")
        tap(-30, sendButton() ?? 510, "3-04-misspelled-sent", atOnce: true)
        if keyboard.exists { app.typeText("Four ") }
        shot("3-05-typing-on")
        diary("3-diary-keyboard")
    }

    func test4Older() {
        app.launch()
        sleep(12)
        tap(180, 775, "4-01-long-chat")
        for i in 1...16 {
            at(200, 260).press(forDuration: 0.02, thenDragTo: at(200, 700), withVelocity: .fast, thenHoldForDuration: 0)
            if i % 8 == 0 { shot("4-02-after-\(i)-swipes") }
        }
        diary("4-diary")
        shot("4-03-older")
        tap(124, sendButton() ?? 811, "4-04-panel-while-reading")
        tap(200, 200, "4-05-panel-closed")
    }

    /// Filmed as well. The last part opens chats and calls the keyboard, which must leave the newest message in view.
    func test6Glide() {
        app.launch()
        sleep(12)
        at(180, 508).tap()
        sleep(3)
        at(180, (sendButton() ?? 811) - 50).tap()
        sleep(2)
        let high = sendButton() ?? 510
        for text in ["Hello there", "This one is longer and needs more than one line in the chat", "Photo"] {
            app.typeText(text)
            say("sends \(text)")
            at(-30, sendButton() ?? high).tap()
            sleep(6)
        }
        sleep(6)
        shot("6-01-photo-sent")
        at(124, high).tap()
        sleep(2)
        at(200, high + 125).tap()
        sleep(1)
        say("sends an emoji")
        at(-30, high).tap()
        sleep(6)
        at(190, -39).tap()
        sleep(2)
        say("sends a sticker")
        at(150, high + 200).tap()
        sleep(6)
        diary("6-diary-1")
        for round in 2...5 {
            at(20, 90).tap()
            sleep(2)
            at(180, 508).tap()
            sleep(3)
            say("calls the keyboard")
            at(180, (sendButton() ?? 811) - 50).tap()
            sleep(2)
            shot("6-2\(round)-keyboard")
            diary("6-diary-\(round)")
        }
    }

    func test7SignIn() {
        app.launch()
        sleep(12)
        tap(341, 115, "7-01-signed-out")
        tap(200, 489, "7-02-password", atOnce: true)
        at(200, 450).press(forDuration: 0.05, thenDragTo: at(200, 300))
        sleep(2)
        shot("7-03-scrolled")
    }

    func test8NewPassword() {
        app.launch()
        sleep(12)
        tap(-86, -53, "8-01-settings")
        for _ in 0..<7 { at(26, 740).press(forDuration: 0.05, thenDragTo: at(26, 180)) }
        sleep(2)
        shot("8-02-settings-end")
        tap(200, 612, "8-03-second-field", atOnce: true)
        tap(30, 30, "8-04-tapped-outside")
    }

    func test5Photo() {
        app.launch()
        sleep(12)
        tap(180, 606, "5-01-group")
        tap(150, -566, "5-02-one-tap-photo")
        tap(238, 84, "5-03-menu")
        tap(200, 450, "5-04-tap-on-the-photo")
        tap(200, 450, "5-05-tap-again")
        tap(20, 84, "5-06-back")
    }
}
