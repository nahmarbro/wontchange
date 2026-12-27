import XCTest
@testable import Wontchange

final class SiteTests: XCTestCase {
    private func place(_ link: String) -> Site.Where { Site.place(for: URL(string: link)!) }

    func testOnlyOurOwnPagesStayInside() {
        XCTAssertEqual(place(Site.home.absoluteString + "u/mar"), .inside)
        XCTAssertEqual(place("https://wontchange.com/shop"), .browser)
        XCTAssertEqual(place("https://\(Site.home.host!).evil.com/"), .browser)
        XCTAssertEqual(place("http://\(Site.home.host!)/"), .browser)
        XCTAssertEqual(place("mailto:wewontchange@yahoo.com"), .phone)
        XCTAssertEqual(place("javascript:alert(1)"), .nowhere)
    }

    func testAlertsOnlyOpenOurPages() {
        XCTAssertEqual(Site.page("/messages?chat=1")?.absoluteString, Site.home.absoluteString + "messages?chat=1")
        for bad in ["https://evil.com", "//evil.com", "/\\evil.com", "messages", ""] { XCTAssertNil(Site.page(bad), bad) }
    }

    func testResetEmailsOpenInTheApp() {
        let link = Site.home.absoluteString + "reset-password?token_hash=a%2Bb&type=recovery"
        XCTAssertEqual(Site.linked(URL(string: link)!), "/reset-password?token_hash=a%2Bb&type=recovery")
        for bad in ["https://evil.com/reset-password", Site.home.absoluteString + "messages"] { XCTAssertNil(Site.linked(URL(string: bad)!), bad) }
    }
}
