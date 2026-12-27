import CoreMedia
import Foundation
import ReplayKit
import WebRTC

/// Sends the screen to a live on a connection of its own. The other half is src/lib/phone-share.server.ts.
final class ScreenSender: NSObject {
    struct Stop: Error { let words: String }

    private static let factory: RTCPeerConnectionFactory = {
        RTCInitializeSSL()
        let encoder = RTCDefaultVideoEncoderFactory()
        // The phone has a chip for this one. Anything else would run out of memory here.
        encoder.preferredCodec = RTCVideoCodecInfo(name: kRTCVideoCodecH264Name)
        return RTCPeerConnectionFactory(encoderFactory: encoder, decoderFactory: RTCDefaultVideoDecoderFactory(), audioDevice: sound)
    }()
    private static let sound = PhoneSound()
    /// Long side of the picture people get. More than this doesn't fit in the memory Apple allows.
    private static let longest = 1280.0

    private let source: RTCVideoSource
    private let capturer: RTCVideoCapturer
    private let failed: (String) -> Void
    private let queue = DispatchQueue(label: "wontchange.screen")
    private var connection: RTCPeerConnection?
    private var video: RTCRtpSender?
    private var token: String?
    private var closed = false
    private var gathered: CheckedContinuation<Void, Never>?
    private var last: (picture: CVPixelBuffer, turn: RTCVideoRotation, at: UInt64)?
    private var repeating: DispatchSourceTimer?
    private var side = 0.0
    private var checkedAt = Date.distantPast
    private var lostAt: Date?

    init(failed: @escaping (String) -> Void) {
        self.failed = failed
        source = Self.factory.videoSource(forScreenCast: true)
        capturer = RTCVideoCapturer(delegate: source)
        super.init()
    }

    func start(ticket: String) async throws {
        let config = RTCConfiguration()
        config.sdpSemantics = .unifiedPlan
        config.bundlePolicy = .maxBundle
        config.iceServers = [RTCIceServer(urlStrings: ["stun:stun.cloudflare.com:3478"])]
        let none = RTCMediaConstraints(mandatoryConstraints: nil, optionalConstraints: nil)
        guard let connection = Self.factory.peerConnection(with: config, constraints: none, delegate: self) else { throw Stop(words: "Your screen couldn't connect. Try again.") }
        queue.sync { self.connection = connection }

        let how = RTCRtpTransceiverInit(), quality = RTCRtpEncodingParameters()
        how.direction = .sendOnly
        quality.maxBitrateBps = 1_500_000
        quality.maxFramerate = 20
        quality.scaleResolutionDownBy = 1.5
        how.sendEncodings = [quality]
        guard let line = connection.addTransceiver(with: Self.factory.videoTrack(with: source, trackId: "screen"), init: how) else { throw Stop(words: "Your screen couldn't connect. Try again.") }
        queue.sync { video = line.sender }

        // Everything WebRTC does to clean up a voice would ruin music and movies.
        let plain = RTCMediaConstraints(mandatoryConstraints: ["googEchoCancellation": "false", "googAutoGainControl": "false", "googNoiseSuppression": "false", "googHighpassFilter": "false"], optionalConstraints: nil)
        let loud = RTCRtpTransceiverInit(), clear = RTCRtpEncodingParameters()
        loud.direction = .sendOnly
        clear.maxBitrateBps = 96_000
        loud.sendEncodings = [clear]
        // No sound line is no reason to stop the picture.
        let soundLine = connection.addTransceiver(with: Self.factory.audioTrack(with: Self.factory.audioSource(with: plain), trackId: "sound"), init: loud)

        let offer: RTCSessionDescription = try await withCheckedThrowingContinuation { done in
            connection.offer(for: none) { sdp, error in
                if let sdp { done.resume(returning: sdp) } else { done.resume(throwing: error ?? Stop(words: "Your screen couldn't connect. Try again.")) }
            }
        }
        try await set { connection.setLocalDescription(offer, completionHandler: $0) }
        await findAddresses(connection)

        var hello = ["act": "start", "ticket": ticket, "sdp": connection.localDescription?.sdp ?? offer.sdp, "mid": line.mid]
        hello["sound"] = soundLine?.mid
        let reply = try await ask(hello)
        guard let answer = reply["sdp"] as? String, let token = reply["token"] as? String else { throw Stop(words: "Your screen couldn't connect. Try again.") }
        queue.sync { self.token = token; checkedAt = Date() }
        try await set { connection.setRemoteDescription(RTCSessionDescription(type: .answer, sdp: answer), completionHandler: $0) }
        queue.async { self.keepRepeating() }
    }

    /// Asks the live whether this screen is still welcome. A missed answer or two is fine.
    func checkIn() async {
        let (token, due, lost): (String?, Bool, Date?) = queue.sync { (self.token, Date().timeIntervalSince(checkedAt) >= 4, lostAt) }
        if let lost, Date().timeIntervalSince(lost) > 15 { return failed("Your screen lost its connection. Start it again from the live.") }
        guard let token, due else { return }
        queue.sync { checkedAt = Date() }
        do { _ = try await ask(["act": "on", "token": token]) } catch let stop as Stop { failed(stop.words) } catch {}
    }

    func hear(_ buffer: CMSampleBuffer) { Self.sound.hear(buffer) }
    func hush(_ on: Bool) { Self.sound.hush(on) }

    func show(_ buffer: CMSampleBuffer) {
        guard CMSampleBufferDataIsReady(buffer), let picture = CMSampleBufferGetImageBuffer(buffer) else { return }
        let turned = (CMGetAttachment(buffer, key: RPVideoSampleOrientationKey as CFString, attachmentModeOut: nil) as? NSNumber).flatMap { CGImagePropertyOrientation(rawValue: $0.uint32Value) }
        let turn: RTCVideoRotation
        switch turned { case .left: turn = ._90; case .right: turn = ._270; case .down: turn = ._180; default: turn = ._0 }
        queue.async { [weak self] in
            guard let self, !closed else { return }
            fit(picture)
            send(picture, turn)
        }
    }

    private func send(_ picture: CVPixelBuffer, _ turn: RTCVideoRotation) {
        let now = DispatchTime.now().uptimeNanoseconds
        last = (picture, turn, now)
        capturer.delegate?.capturer(capturer, didCapture: RTCVideoFrame(buffer: RTCCVPixelBuffer(pixelBuffer: picture), rotation: turn, timeStampNs: Int64(now)))
    }

    /// The phone sends no pictures while nothing moves. Somebody who just came in still needs one.
    private func keepRepeating() {
        guard !closed, repeating == nil else { return }
        let timer = DispatchSource.makeTimerSource(queue: queue)
        timer.schedule(deadline: .now() + 0.5, repeating: 0.5)
        timer.setEventHandler { [weak self] in
            guard let self, let last, DispatchTime.now().uptimeNanoseconds - last.at > 450_000_000 else { return }
            send(last.picture, last.turn)
        }
        timer.resume()
        repeating = timer
    }

    private func fit(_ picture: CVPixelBuffer) {
        let long = Double(max(CVPixelBufferGetWidth(picture), CVPixelBufferGetHeight(picture)))
        guard long != side, let video else { return }
        side = long
        let how = video.parameters
        how.encodings.first?.scaleResolutionDownBy = NSNumber(value: max(1, long / Self.longest))
        video.parameters = how
    }

    func close() {
        let token: String? = queue.sync {
            guard !closed else { return nil }
            closed = true
            repeating?.cancel(); repeating = nil; last = nil
            connection?.close(); connection = nil; video = nil
            defer { self.token = nil }
            return self.token
        }
        guard let token else { return }
        // The phone ends this whole process right after, so wait a moment for the goodbye to go out.
        let sent = DispatchSemaphore(value: 0)
        Task.detached { _ = try? await Self.post(["act": "off", "token": token]); sent.signal() }
        _ = sent.wait(timeout: .now() + 2)
    }

    // MARK: Talking to the site

    private func ask(_ body: [String: String]) async throws -> [String: Any] {
        let reply = try await Self.post(body)
        if let words = reply["stop"] as? String { throw Stop(words: words) }
        return reply
    }

    private static func post(_ body: [String: String]) async throws -> [String: Any] {
        var request = URLRequest(url: Site.home.appendingPathComponent("api/phone-share"), timeoutInterval: 12)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try JSONSerialization.data(withJSONObject: body)
        let (data, _) = try await URLSession.shared.data(for: request)
        return try JSONSerialization.jsonObject(with: data) as? [String: Any] ?? [:]
    }

    private func set(_ work: (@escaping (Error?) -> Void) -> Void) async throws {
        try await withCheckedThrowingContinuation { (done: CheckedContinuation<Void, Error>) in
            work { error in if let error { done.resume(throwing: error) } else { done.resume() } }
        }
    }

    private func findAddresses(_ connection: RTCPeerConnection) async {
        await withCheckedContinuation { (done: CheckedContinuation<Void, Never>) in
            queue.async {
                if connection.iceGatheringState == .complete { return done.resume() }
                self.gathered = done
                self.queue.asyncAfter(deadline: .now() + 1.5) { self.foundAddresses() }
            }
        }
    }
    private func foundAddresses() { gathered?.resume(); gathered = nil }
}

extension ScreenSender: RTCPeerConnectionDelegate {
    func peerConnection(_ peerConnection: RTCPeerConnection, didChange newState: RTCIceGatheringState) {
        if newState == .complete { queue.async { self.foundAddresses() } }
    }
    func peerConnection(_ peerConnection: RTCPeerConnection, didChange newState: RTCIceConnectionState) {
        queue.async {
            switch newState {
            case .connected, .completed: self.lostAt = nil
            case .disconnected, .failed: self.lostAt = self.lostAt ?? Date()
            default: break
            }
        }
    }
    func peerConnection(_ peerConnection: RTCPeerConnection, didChange stateChanged: RTCSignalingState) {}
    func peerConnection(_ peerConnection: RTCPeerConnection, didAdd stream: RTCMediaStream) {}
    func peerConnection(_ peerConnection: RTCPeerConnection, didRemove stream: RTCMediaStream) {}
    func peerConnectionShouldNegotiate(_ peerConnection: RTCPeerConnection) {}
    func peerConnection(_ peerConnection: RTCPeerConnection, didGenerate candidate: RTCIceCandidate) {}
    func peerConnection(_ peerConnection: RTCPeerConnection, didRemove candidates: [RTCIceCandidate]) {}
    func peerConnection(_ peerConnection: RTCPeerConnection, didOpen dataChannel: RTCDataChannel) {}
}
