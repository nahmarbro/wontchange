import XCTest
@testable import Wontchange

final class ScreenShareTests: XCTestCase {
    func testANoteGoesStale() {
        let now = Date()
        XCTAssertTrue(ScreenShare.isFresh(String(now.timeIntervalSince1970 - 2), now: now))
        XCTAssertFalse(ScreenShare.isFresh(String(now.timeIntervalSince1970 - 20), now: now))
        for bad in [nil, "", "soon"] { XCTAssertFalse(ScreenShare.isFresh(bad, now: now)) }
    }
}
