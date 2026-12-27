import AVFoundation
import UIKit
import WebRTC

/// The sound of a live, kept in the app. The page still decides who is heard and talks to the server; this only does the sound.
/// The other half is src/lib/app-voice.ts.
@MainActor
final class AppVoice: NSObject {
    struct Trouble: Error { let words: String }
    private static let device = VoiceDevice()
    private static let factory: RTCPeerConnectionFactory = {
        RTCInitializeSSL()
        return RTCPeerConnectionFactory(encoderFactory: nil, decoderFactory: nil, audioDevice: device)
    }()

    /// Says something to the page.
    var tell: (String) -> Void = { _ in }
    private var connection: RTCPeerConnection?
    private var mic: RTCAudioTrack?
    /// Remembered through a reconnect, so a muted mic never comes back on by itself.
    private var micOn = true
    private var loud: [String: Double] = [:]
    private var pass = ""
    private var listening: Timer?
    private var checking: Task<Void, Never>?
    private var losing: Task<Void, Never>?

    static func allowed() async -> Bool {
        await withCheckedContinuation { done in AVAudioSession.sharedInstance().requestRecordPermission { done.resume(returning: $0) } }
    }

    /// Answers one request from the page.
    func handle(_ act: String, _ body: [String: Any]) async throws -> Any {
        switch act {
        case "voiceAllow": return await Self.allowed()
        case "voiceOpen": try open(pass: body["pass"] as? String ?? "")
        case "voiceSend": return try await send()
        case "voiceAnswer":
            guard let connection, let sdp = body["sdp"] as? String else { throw Self.gone }
            try await Self.wait { connection.setRemoteDescription(RTCSessionDescription(type: .answer, sdp: sdp), completionHandler: $0) }
        case "voiceOffer": return try await answer(body["sdp"] as? String ?? "")
        case "voiceLoud":
            guard let mid = body["mid"] as? String, let value = body["loud"] as? Double else { break }
            loud[mid] = max(0, min(1, value))
            turn(mid)
        case "voiceMic":
            Self.device.mic(loud: Float(body["loud"] as? Double ?? 1))
            micOn = body["on"] as? Bool ?? true
            mic?.isEnabled = micOn
        case "voiceClose": close()
        default: throw Trouble(words: "Update Wontchange to use this.")
        }
        return NSNull()
    }
    private static let gone = Trouble(words: "The live's sound stopped. Trying again…")

    private func open(pass: String) throws {
        close()
        let config = RTCConfiguration()
        config.sdpSemantics = .unifiedPlan
        config.bundlePolicy = .maxBundle
        config.iceServers = [RTCIceServer(urlStrings: ["stun:stun.cloudflare.com:3478"])]
        guard let made = Self.factory.peerConnection(with: config, constraints: Self.plain, delegate: self) else { throw Self.gone }
        connection = made
        self.pass = pass
        listening = Timer.scheduledTimer(withTimeInterval: 0.15, repeats: true) { [weak self] _ in Task { @MainActor in self?.listen() } }
        checking = Task { [weak self] in
            while !Task.isCancelled {
                try? await Task.sleep(nanoseconds: 4_000_000_000)
                if Task.isCancelled { return }
                await self?.checkIn()
            }
        }
    }
    private static var plain: RTCMediaConstraints { RTCMediaConstraints(mandatoryConstraints: nil, optionalConstraints: nil) }

    private func send() async throws -> [String: String] {
        guard let connection else { throw Self.gone }
        guard await Self.allowed() else { throw Trouble(words: "Allow the microphone for Wontchange in your phone's settings, then try again.") }
        // The phone's own voice unit already does all of this. Twice makes voices sound like they're underwater.
        let off = RTCMediaConstraints(mandatoryConstraints: ["googEchoCancellation": "false", "googAutoGainControl": "false", "googNoiseSuppression": "false", "googHighpassFilter": "false"], optionalConstraints: nil)
        let track = Self.factory.audioTrack(with: Self.factory.audioSource(with: off), trackId: "voice")
        let how = RTCRtpTransceiverInit()
        how.direction = .sendOnly
        guard let line = connection.addTransceiver(with: track, init: how) else { throw Self.gone }
        track.isEnabled = micOn
        mic = track
        let offer = try await Self.words { connection.offer(for: Self.plain, completionHandler: $0) }
        try await Self.wait { connection.setLocalDescription(offer, completionHandler: $0) }
        await gathered(connection)
        return ["sdp": connection.localDescription?.sdp ?? offer.sdp, "mid": line.mid]
    }

    private func answer(_ sdp: String) async throws -> [String: String] {
        guard let connection else { throw Self.gone }
        try await Self.wait { connection.setRemoteDescription(RTCSessionDescription(type: .offer, sdp: sdp), completionHandler: $0) }
        // Before the answer, so nobody bursts in at full volume.
        for line in connection.transceivers { turn(line.mid) }
        let answer = try await Self.words { connection.answer(for: Self.plain, completionHandler: $0) }
        try await Self.wait { connection.setLocalDescription(answer, completionHandler: $0) }
        await gathered(connection)
        return ["sdp": connection.localDescription?.sdp ?? answer.sdp]
    }

    private func turn(_ mid: String) {
        guard let value = loud[mid], let track = connection?.transceivers.first(where: { $0.mid == mid })?.receiver.track as? RTCAudioTrack else { return }
        track.source.volume = value
    }

    func close() {
        listening?.invalidate(); listening = nil
        checking?.cancel(); checking = nil
        losing?.cancel(); losing = nil
        connection?.close(); connection = nil
        mic = nil; loud = [:]; pass = ""
    }

    private func lost() { guard connection != nil else { return }; close(); tell("{\"lost\":true}") }

    /// Who is talking, for the glow around them.
    private func listen() {
        guard let connection, UIApplication.shared.applicationState == .active else { return }
        connection.statistics { [weak self] report in
            var levels: [String: Double] = [:]
            for part in report.statistics.values {
                guard let level = (part.values["audioLevel"] as? NSNumber)?.doubleValue else { continue }
                if part.type == "media-source" { levels["me"] = level }
                if part.type == "inbound-rtp", let mid = part.values["mid"] as? String { levels[mid] = level }
            }
            guard !levels.isEmpty, let data = try? JSONSerialization.data(withJSONObject: ["levels": levels]), let words = String(data: data, encoding: .utf8) else { return }
            Task { @MainActor in self?.tell(words) }
        }
    }

    /// The phone puts the page to sleep while they're in another app. They're still talking, so the app says so for them.
    private func checkIn() async {
        guard connection != nil, UIApplication.shared.applicationState != .active, !pass.isEmpty else { return }
        var request = URLRequest(url: Site.home.appendingPathComponent("api/live-voice"), timeoutInterval: 10)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try? JSONSerialization.data(withJSONObject: ["pass": pass])
        guard let (data, _) = try? await URLSession.shared.data(for: request), let reply = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else { return }
        if reply["stop"] != nil { lost() }
    }

    private func gathered(_ connection: RTCPeerConnection) async {
        for _ in 0..<30 where connection.iceGatheringState != .complete { try? await Task.sleep(nanoseconds: 50_000_000) }
    }
    private static func wait(_ work: (@escaping (Error?) -> Void) -> Void) async throws {
        try await withCheckedThrowingContinuation { (done: CheckedContinuation<Void, Error>) in work { error in if let error { done.resume(throwing: error) } else { done.resume() } } }
    }
    private static func words(_ work: (@escaping (RTCSessionDescription?, Error?) -> Void) -> Void) async throws -> RTCSessionDescription {
        try await withCheckedThrowingContinuation { done in work { sdp, error in if let sdp { done.resume(returning: sdp) } else { done.resume(throwing: error ?? gone) } } }
    }
}

extension AppVoice: RTCPeerConnectionDelegate {
    nonisolated func peerConnection(_ peerConnection: RTCPeerConnection, didChange newState: RTCIceConnectionState) {
        Task { @MainActor in
            guard peerConnection === connection else { return }
            losing?.cancel(); losing = nil
            if newState == .failed { lost() }
            // Phones drop for a second when switching between wifi and data.
            if newState == .disconnected { losing = Task { [weak self] in try? await Task.sleep(nanoseconds: 8_000_000_000); if !Task.isCancelled { self?.lost() } } }
        }
    }
    nonisolated func peerConnection(_ peerConnection: RTCPeerConnection, didChange newState: RTCIceGatheringState) {}
    nonisolated func peerConnection(_ peerConnection: RTCPeerConnection, didChange stateChanged: RTCSignalingState) {}
    nonisolated func peerConnection(_ peerConnection: RTCPeerConnection, didAdd stream: RTCMediaStream) {}
    nonisolated func peerConnection(_ peerConnection: RTCPeerConnection, didRemove stream: RTCMediaStream) {}
    nonisolated func peerConnectionShouldNegotiate(_ peerConnection: RTCPeerConnection) {}
    nonisolated func peerConnection(_ peerConnection: RTCPeerConnection, didGenerate candidate: RTCIceCandidate) {}
    nonisolated func peerConnection(_ peerConnection: RTCPeerConnection, didRemove candidates: [RTCIceCandidate]) {}
    nonisolated func peerConnection(_ peerConnection: RTCPeerConnection, didOpen dataChannel: RTCDataChannel) {}
}
