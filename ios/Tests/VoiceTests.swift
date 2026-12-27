import XCTest
@testable import Wontchange

final class VoiceTests: XCTestCase {
    func testTurningTheMicUpNeverWrapsAround() {
        XCTAssertEqual(VoiceDevice.louder(1000, 0.5), 500)
        XCTAssertEqual(VoiceDevice.louder(1000, 0), 0)
        XCTAssertEqual(VoiceDevice.louder(30_000, 2), 32_767)
        XCTAssertEqual(VoiceDevice.louder(-30_000, 2), -32_768)
    }

    /// Two connections in the same app: one sends a voice, the other answers.
    @MainActor
    func testItMakesAnOfferToListenTo() async throws {
        let voice = AppVoice()
        do { _ = try await voice.handle("voiceOffer", ["sdp": ""]); XCTFail("Nothing is open yet") } catch {}
        _ = try await voice.handle("voiceOpen", ["pass": ""])
        do { _ = try await voice.handle("voiceOffer", ["sdp": "nonsense"]); XCTFail("That isn't an offer") } catch {}
        _ = try await voice.handle("voiceLoud", ["mid": "0", "loud": 0.4])
        let offer = "v=0\r\no=- 1 1 IN IP4 127.0.0.1\r\ns=-\r\nt=0 0\r\na=group:BUNDLE 0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\nc=IN IP4 0.0.0.0\r\na=rtcp-mux\r\na=ice-ufrag:abcd\r\na=ice-pwd:abcdefghijklmnopqrstuvwx\r\na=fingerprint:sha-256 " + Array(repeating: "AB", count: 32).joined(separator: ":") + "\r\na=setup:actpass\r\na=mid:0\r\na=sendonly\r\na=rtpmap:111 opus/48000/2\r\na=msid:a b\r\na=ssrc:1 cname:x\r\n"
        let reply = try await voice.handle("voiceOffer", ["sdp": offer]) as? [String: String]
        XCTAssertTrue(reply?["sdp"]?.contains("a=recvonly") ?? false)
        voice.close()
    }
}
