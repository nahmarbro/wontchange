import AVFoundation
import CoreMedia
import WebRTC

/// The phone's own sound, handed to WebRTC as if it were a microphone. It never opens the real microphone, and never plays anything.
final class PhoneSound: NSObject, RTCAudioDevice {
    private static let rate = 48_000.0
    /// One channel, to stay small. The recorder has very little memory.
    private static let form = AVAudioFormat(commonFormat: .pcmFormatInt16, sampleRate: rate, channels: 1, interleaved: true)!

    private let queue = DispatchQueue(label: "wontchange.sound")
    private var delegate: RTCAudioDeviceDelegate?
    private var converter: AVAudioConverter?
    private var sent = 0.0
    private var recording = false
    private var hushed = false

    /// Keeps the picture going and leaves the sound out.
    func hush(_ on: Bool) { queue.async { self.hushed = on } }

    func hear(_ buffer: CMSampleBuffer) {
        queue.async { [weak self] in
            guard let self, recording, !hushed, let delegate, let sound = convert(buffer), sound.frameLength > 0 else { return }
            var flags: AudioUnitRenderActionFlags = [], at = AudioTimeStamp()
            at.mSampleTime = sent
            at.mHostTime = mach_absolute_time()
            at.mFlags = [.sampleTimeValid, .hostTimeValid]
            sent += Double(sound.frameLength)
            _ = delegate.deliverRecordedData(&flags, &at, 1, sound.frameLength, sound.audioBufferList, nil, nil)
        }
    }

    /// Apps play at different speeds, in one or two channels, and the phone sometimes swaps the bytes around. This evens it all out.
    private func convert(_ buffer: CMSampleBuffer) -> AVAudioPCMBuffer? {
        guard CMSampleBufferDataIsReady(buffer), let description = CMSampleBufferGetFormatDescription(buffer) else { return nil }
        let from = AVAudioFormat(cmAudioFormatDescription: description)
        let count = AVAudioFrameCount(CMSampleBufferGetNumSamples(buffer))
        guard count > 0, let raw = AVAudioPCMBuffer(pcmFormat: from, frameCapacity: count) else { return nil }
        raw.frameLength = count
        guard CMSampleBufferCopyPCMDataIntoAudioBufferList(buffer, at: 0, frameCount: Int32(count), into: raw.mutableAudioBufferList) == noErr else { return nil }
        if converter?.inputFormat != from {
            converter = AVAudioConverter(from: from, to: Self.form)
            converter?.downmix = true
        }
        let room = AVAudioFrameCount((Double(count) * Self.rate / from.sampleRate).rounded(.up)) + 64
        guard let converter, let out = AVAudioPCMBuffer(pcmFormat: Self.form, frameCapacity: room) else { return nil }
        var given = false, problem: NSError?
        let how = converter.convert(to: out, error: &problem) { _, status in
            status.pointee = given ? .noDataNow : .haveData
            defer { given = true }
            return given ? nil : raw
        }
        return how == .error ? nil : out
    }

    // MARK: What WebRTC asks a microphone

    var deviceInputSampleRate: Double { Self.rate }
    var inputIOBufferDuration: TimeInterval { 0.02 }
    var inputNumberOfChannels: Int { 1 }
    var inputLatency: TimeInterval { 0 }
    var deviceOutputSampleRate: Double { Self.rate }
    var outputIOBufferDuration: TimeInterval { 0.02 }
    var outputNumberOfChannels: Int { 1 }
    var outputLatency: TimeInterval { 0 }

    var isInitialized: Bool { queue.sync { delegate != nil } }
    func initialize(with delegate: RTCAudioDeviceDelegate) -> Bool { queue.sync { self.delegate = delegate }; return true }
    func terminateDevice() -> Bool { queue.sync { recording = false; delegate = nil; converter = nil }; return true }

    private(set) var isRecordingInitialized = false
    func initializeRecording() -> Bool { isRecordingInitialized = true; return true }
    var isRecording: Bool { queue.sync { recording } }
    func startRecording() -> Bool { queue.sync { recording = true }; return true }
    func stopRecording() -> Bool { queue.sync { recording = false }; isRecordingInitialized = false; return true }

    private(set) var isPlayoutInitialized = false
    private(set) var isPlaying = false
    func initializePlayout() -> Bool { isPlayoutInitialized = true; return true }
    func startPlayout() -> Bool { isPlaying = true; return true }
    func stopPlayout() -> Bool { isPlaying = false; isPlayoutInitialized = false; return true }
}
