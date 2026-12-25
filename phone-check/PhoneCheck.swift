import XCTest

/// Temporary: walks through the app on a simulated iPhone, with made-up chats, and takes pictures.
final class PhoneCheck: XCTestCase {
    let app = XCUIApplication(bundleIdentifier: "com.elelany.messenger")
    var web: XCUIElement { app.webViews.firstMatch }

    override func setUp() { continueAfterFailure = true }

    func shot(_ name: String) {
        let image = XCUIScreen.main.screenshot().image
        let size = CGSize(width: 390, height: 390 * image.size.height / image.size.width)
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        let jpeg = UIGraphicsImageRenderer(size: size, format: format).jpegData(withCompressionQuality: 0.6) { _ in
            image.draw(in: CGRect(origin: .zero, size: size))
        }
        try? jpeg.write(to: URL(fileURLWithPath: "/tmp/shots/\(name).jpg"))
    }

    func dump(_ name: String) {
        try? app.debugDescription.write(toFile: "/tmp/shots/\(name).txt", atomically: true, encoding: .utf8)
    }

    func find(_ start: String) -> XCUIElement {
        web.descendants(matching: .any).matching(NSPredicate(format: "label BEGINSWITH %@ OR placeholderValue BEGINSWITH %@", start, start)).firstMatch
    }

    @discardableResult
    func tap(_ start: String) -> Bool {
        let element = find(start)
        guard element.waitForExistence(timeout: 8) else { XCTFail("not found: \(start)"); return false }
        element.tap()
        sleep(2)
        return true
    }

    func test1Chat() {
        app.launch()
        XCTAssert(web.waitForExistence(timeout: 30))
        sleep(5)
        shot("1-list"); dump("1-list")
        tap("Mira")
        shot("2-chat"); dump("2-chat")
        let box = web.textViews.firstMatch
        if box.exists { box.tap() } else { XCTFail("no message box") }
        sleep(2)
        shot("3-keyboard")
        app.typeText("Hello from the simulated iPhone")
        sleep(1)
        shot("4-typed")
        tap("Send")
        shot("5-sent")
        sleep(4)
        shot("6-answer")
    }

    func test2SmallField() {
        app.launch()
        XCTAssert(web.waitForExistence(timeout: 30))
        sleep(4)
        tap("Add contact")
        tap("Their email address")
        shot("7-small-field"); dump("7-small-field")
    }

    func test3SignIn() {
        app.launch()
        XCTAssert(web.waitForExistence(timeout: 30))
        sleep(4)
        tap("Sign out")
        shot("8-signed-out"); dump("8-signed-out")
        let password = web.secureTextFields.firstMatch
        if password.waitForExistence(timeout: 5) { password.tap() }
        sleep(2)
        shot("9-password")
    }
}
