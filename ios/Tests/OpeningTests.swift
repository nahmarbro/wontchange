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

    /// Opens the real thing and looks at it as it goes. The build prints the pictures (.github/workflows/ios.yml).
    @MainActor
    func testTheFirstThingYouSeeIsTheIntro() async throws {
        let window = UIWindow(frame: CGRect(x: 0, y: 0, width: 390, height: 844))
        let start = Date()
        window.rootViewController = WebController()
        window.makeKeyAndVisible()
        let folder = URL(fileURLWithPath: "/tmp/opening")
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        for step in 0..<24 {
            let format = UIGraphicsImageRendererFormat()
            format.scale = 0.5
            let ms = Int(Date().timeIntervalSince(start) * 1000)
            let picture = UIGraphicsImageRenderer(bounds: window.bounds, format: format).image { _ in window.drawHierarchy(in: window.bounds, afterScreenUpdates: false) }
            try? picture.jpegData(compressionQuality: 0.5)?.write(to: folder.appendingPathComponent(String(format: "%02d-%05d.jpg", step, ms)))
            if step == 0 { XCTAssertTrue(window.rootViewController!.view.subviews.last is OpeningView) }
            try await Task.sleep(nanoseconds: step < 12 ? 150_000_000 : 700_000_000)
        }
        window.isHidden = true
    }
}
