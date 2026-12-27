import AVFoundation
import WebRTC

/// The microphone and the speaker for a live, run by the app instead of the web page. That's what makes both volumes possible.
/// Apple's voice unit takes everybody's voices back out of the microphone. "Mix with others" lets a video in another app play without ending the live.
final class VoiceDevice: NSObject, RTCAudioDevice {
    private static let rate = 48_000.0
    private static let most = 8192

    private let lock = NSRecursiveLock()
    private let queue = DispatchQueue(label: "wontchange.voice")
    private var delegate: RTCAudioDeviceDelegate?
    private var unit: AudioUnit?
    private var wantsPlay = false, wantsMic = false
    private let room = UnsafeMutablePointer<Int16>.allocate(capacity: VoiceDevice.most)
    /// 1 is normal, 0 is silent. Read while sound is running, so it's only ever swapped whole.
    private let gain = UnsafeMutablePointer<Float>.allocate(capacity: 1)

    override init() {
        super.init()
        gain.initialize(to: 1)
        let center = NotificationCenter.default
        center.addObserver(self, selector: #selector(interrupted), name: AVAudioSession.interruptionNotification, object: nil)
        center.addObserver(self, selector: #selector(restart), name: AVAudioSession.mediaServicesWereResetNotification, object: nil)
    }

    func mic(loud: Float) { gain.pointee = max(0, min(2, loud)) }

    @objc private func interrupted(_ note: Notification) {
        // After a phone call or an alarm, start again.
        if note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt == AVAudioSession.InterruptionType.ended.rawValue { restart() }
    }
    @objc private func restart() { queue.async { _ = self.rebuild() } }

    private func tearDown() {
        guard let unit else { return }
        AudioOutputUnitStop(unit)
        AudioUnitUninitialize(unit)
        AudioComponentInstanceDispose(unit)
        self.unit = nil
    }

    private func rebuild() -> Bool {
        lock.lock(); defer { lock.unlock() }
        tearDown()
        let session = AVAudioSession.sharedInstance()
        guard wantsPlay || wantsMic else { try? session.setActive(false, options: .notifyOthersOnDeactivation); return true }
        do {
            if wantsMic { try session.setCategory(.playAndRecord, mode: .voiceChat, options: [.mixWithOthers, .defaultToSpeaker, .allowBluetooth, .allowBluetoothA2DP]) }
            else { try session.setCategory(.playback, mode: .default, options: [.mixWithOthers]) }
            try session.setPreferredSampleRate(Self.rate)
            try session.setPreferredIOBufferDuration(0.02)
            try session.setActive(true)
        } catch { return false }

        var what = AudioComponentDescription(componentType: kAudioUnitType_Output, componentSubType: wantsMic ? kAudioUnitSubType_VoiceProcessingIO : kAudioUnitSubType_RemoteIO, componentManufacturer: kAudioUnitManufacturer_Apple, componentFlags: 0, componentFlagsMask: 0)
        var made: AudioUnit?
        guard let part = AudioComponentFindNext(nil, &what), AudioComponentInstanceNew(part, &made) == noErr, let made else { return false }
        unit = made
        var form = AudioStreamBasicDescription(mSampleRate: Self.rate, mFormatID: kAudioFormatLinearPCM, mFormatFlags: kAudioFormatFlagIsSignedInteger | kAudioFormatFlagIsPacked, mBytesPerPacket: 2, mFramesPerPacket: 1, mBytesPerFrame: 2, mChannelsPerFrame: 1, mBitsPerChannel: 16, mReserved: 0)
        let formSize = UInt32(MemoryLayout<AudioStreamBasicDescription>.size), callSize = UInt32(MemoryLayout<AURenderCallbackStruct>.size)
        let me = Unmanaged.passUnretained(self).toOpaque()
        var play = AURenderCallbackStruct(inputProc: { me, flags, time, _, frames, list in Unmanaged<VoiceDevice>.fromOpaque(me).takeUnretainedValue().play(flags, time, frames, list) }, inputProcRefCon: me)
        var ok = AudioUnitSetProperty(made, kAudioUnitProperty_StreamFormat, kAudioUnitScope_Input, 0, &form, formSize) == noErr
            && AudioUnitSetProperty(made, kAudioUnitProperty_SetRenderCallback, kAudioUnitScope_Input, 0, &play, callSize) == noErr
        if ok, wantsMic {
            var on: UInt32 = 1
            var hear = AURenderCallbackStruct(inputProc: { me, flags, time, _, frames, _ in Unmanaged<VoiceDevice>.fromOpaque(me).takeUnretainedValue().hear(flags, time, frames) }, inputProcRefCon: me)
            ok = AudioUnitSetProperty(made, kAudioOutputUnitProperty_EnableIO, kAudioUnitScope_Input, 1, &on, UInt32(MemoryLayout<UInt32>.size)) == noErr
                && AudioUnitSetProperty(made, kAudioUnitProperty_StreamFormat, kAudioUnitScope_Output, 1, &form, formSize) == noErr
                && AudioUnitSetProperty(made, kAudioOutputUnitProperty_SetInputCallback, kAudioUnitScope_Global, 1, &hear, callSize) == noErr
            if #available(iOS 17, *) {
                // Otherwise the phone turns a shared video far down whenever somebody talks.
                var duck = AUVoiceIOOtherAudioDuckingConfiguration(mEnableAdvancedDucking: false, mDuckingLevel: .min)
                AudioUnitSetProperty(made, kAUVoiceIOProperty_OtherAudioDuckingConfiguration, kAudioUnitScope_Global, 0, &duck, UInt32(MemoryLayout<AUVoiceIOOtherAudioDuckingConfiguration>.size))
            }
        }
        guard ok, AudioUnitInitialize(made) == noErr, AudioOutputUnitStart(made) == noErr else { tearDown(); return false }
        return true
    }

    private func play(_ flags: UnsafeMutablePointer<AudioUnitRenderActionFlags>, _ time: UnsafePointer<AudioTimeStamp>, _ frames: UInt32, _ list: UnsafeMutablePointer<AudioBufferList>?) -> OSStatus {
        guard let list else { return noErr }
        if wantsPlay, let delegate, delegate.getPlayoutData(flags, time, 0, frames, list) == noErr { return noErr }
        for part in UnsafeMutableAudioBufferListPointer(list) { if let data = part.mData { memset(data, 0, Int(part.mDataByteSize)) } }
        flags.pointee.insert(.unitRenderAction_OutputIsSilence)
        return noErr
    }

    private func hear(_ flags: UnsafeMutablePointer<AudioUnitRenderActionFlags>, _ time: UnsafePointer<AudioTimeStamp>, _ frames: UInt32) -> OSStatus {
        guard let unit, let delegate, Int(frames) <= Self.most else { return noErr }
        var list = AudioBufferList(mNumberBuffers: 1, mBuffers: AudioBuffer(mNumberChannels: 1, mDataByteSize: frames * 2, mData: UnsafeMutableRawPointer(room)))
        let got = AudioUnitRender(unit, flags, time, 1, frames, &list)
        guard got == noErr else { return got }
        let loud = gain.pointee
        if loud != 1 { for i in 0..<Int(frames) { room[i] = Self.louder(room[i], loud) } }
        return delegate.deliverRecordedData(flags, time, 1, frames, &list, nil, nil)
    }
    /// Too loud gets flattened instead of wrapping around into noise.
    static func louder(_ sample: Int16, _ by: Float) -> Int16 { Int16(max(-32_768, min(32_767, Float(sample) * by))) }

    // MARK: What WebRTC asks

    var deviceInputSampleRate: Double { Self.rate }
    var inputIOBufferDuration: TimeInterval { 0.02 }
    var inputNumberOfChannels: Int { 1 }
    var inputLatency: TimeInterval { AVAudioSession.sharedInstance().inputLatency }
    var deviceOutputSampleRate: Double { Self.rate }
    var outputIOBufferDuration: TimeInterval { 0.02 }
    var outputNumberOfChannels: Int { 1 }
    var outputLatency: TimeInterval { AVAudioSession.sharedInstance().outputLatency }

    var isInitialized: Bool { delegate != nil }
    func initialize(with delegate: RTCAudioDeviceDelegate) -> Bool { self.delegate = delegate; return true }
    func terminateDevice() -> Bool { wantsPlay = false; wantsMic = false; _ = rebuild(); delegate = nil; return true }

    private(set) var isPlayoutInitialized = false
    var isPlaying: Bool { wantsPlay }
    func initializePlayout() -> Bool { isPlayoutInitialized = true; return true }
    func startPlayout() -> Bool { if wantsPlay { return true }; wantsPlay = true; return rebuild() }
    func stopPlayout() -> Bool { isPlayoutInitialized = false; if wantsPlay { wantsPlay = false; return rebuild() }; return true }

    private(set) var isRecordingInitialized = false
    var isRecording: Bool { wantsMic }
    func initializeRecording() -> Bool { isRecordingInitialized = true; return true }
    func startRecording() -> Bool { if wantsMic { return true }; wantsMic = true; return rebuild() }
    func stopRecording() -> Bool { isRecordingInitialized = false; if wantsMic { wantsMic = false; return rebuild() }; return true }
}
