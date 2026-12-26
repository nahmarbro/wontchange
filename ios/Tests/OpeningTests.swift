import XCTest
@testable import Wontchange

final class OpeningTests: XCTestCase {
    func testTheIntroIsInsideTheApp() throws {
        let page = try XCTUnwrap(OpeningView.page())
        XCTAssertTrue(page.contains("window.wcIntro"))
        XCTAssertTrue(page.contains("WCInter"))
    }

    @MainActor
    func testItPlaysThenGetsOutOfTheWay() async {
        let opening = OpeningView(frame: CGRect(x: 0, y: 0, width: 390, height: 844))
        let window = UIWindow(frame: opening.bounds)
        window.addSubview(opening)
        window.isHidden = false
        opening.play()
        XCTAssertFalse(opening.isOver)
        opening.ready()
        await opening.finished()
        XCTAssertTrue(opening.isOver)
        XCTAssertNil(opening.superview)
    }
}
