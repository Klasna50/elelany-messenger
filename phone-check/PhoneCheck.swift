import XCTest

/// Temporary: walks through the app on a simulated iPhone, with made-up chats, and takes pictures.
/// It taps on places instead of looking elements up, because reading a web page's elements is slow.
final class PhoneCheck: XCTestCase {
    let app = XCUIApplication(bundleIdentifier: "com.elelany.messenger")
    var size = CGSize.zero

    override func setUp() {
        continueAfterFailure = true
        size = XCUIScreen.main.screenshot().image.size
        app.launch()
        sleep(8)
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

    func swipe(_ from: CGFloat, _ to: CGFloat, _ name: String) {
        at(from, 420).press(forDuration: 0.05, thenDragTo: at(to, 420))
        sleep(2)
        shot(name)
    }

    func test1Chat() {
        shot("01-list")
        tap(180, 508, "02-one-tap-chat")
        tap(180, -114, "03-keyboard")
        app.typeText("Hello")
        sleep(1)
        shot("04-typed")
        swipe(1, 330, "05-swiped-back")
        swipe(-1, 60, "06-swiped-forward")
        swipe(1, 330, "07-back-again")
        tap(201, -53, "08-calls")
        tap(-86, -53, "09-settings")
    }

    func test2Photo() {
        tap(180, 606, "10-group")
        tap(150, -566, "11-one-tap-photo")
        swipe(1, 330, "12-photo-closed")
        swipe(-1, 60, "13-photo-again")
        swipe(1, 330, "14-photo-closed-again")
        swipe(1, 330, "15-list")
        tap(150, 190, "16-search")
    }
}
