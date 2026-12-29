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

    /// Filmed: a chat slides in, the picker opens and closes, its tabs, the picker for the keyboard.
    func testPicker() {
        app.launch()
        sleep(14)
        shot("01-list", wide: 402)
        let chat = app.webViews.staticTexts["Mira"].firstMatch
        say("Mira at \(chat.exists ? "\(chat.frame)" : "nowhere")")
        let row = chat.exists ? chat.frame.midY + 15 : 600
        say("opens the chat")
        at(180, row).tap()
        sleep(3)
        shot("02-chat", wide: 402)
        let low = sendButton() ?? 811
        for round in 1...2 {
            say("opens the picker \(round)")
            at(124, low).tap()
            sleep(3)
            shot("03-picker-\(round)", wide: 402)
            say("stickers \(round)")
            at(200, -39).tap()
            sleep(3)
            shot("04-stickers-\(round)", wide: 402)
            say("emojis \(round)")
            at(115, -39).tap()
            sleep(2)
            say("closes it \(round)")
            at(200, 250).tap()
            at(180, 85).tap()
            sleep(1)
            at(20, 90).tap()
            sleep(2)
            say("opens the chat again \(round)")
            at(180, row).tap()
            sleep(3)
        }
        say("keyboard")
        at(180, (sendButton() ?? low) - 50).tap()
        sleep(3)
        say("picker for keyboard")
        at(124, sendButton() ?? 510).tap()
        sleep(3)
        shot("05-for-keyboard", wide: 402)
        say("keyboard for picker")
        at(124, sendButton() ?? 510).tap()
        sleep(3)
        say("back")
        at(20, 90).tap()
        sleep(2)
    }
}
