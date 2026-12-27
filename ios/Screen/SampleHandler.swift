import ReplayKit

/// The phone runs this by itself while a screen is being shared, even when Wontchange is closed. It has very little memory, so it only does one thing.
final class SampleHandler: RPBroadcastSampleHandler {
    private var sender: ScreenSender?
    private var beating: Task<Void, Never>?
    private var ended = false

    override func broadcastStarted(withSetupInfo setupInfo: [String: NSObject]?) {
        guard let ticket = ScreenShare.read(.ticket) else { return finish("Open a live in Wontchange and tap Share your screen first.") }
        // One use only.
        ScreenShare.write(.ticket, nil)
        ScreenShare.write(.hush, nil)
        listenForStop()
        let sender = ScreenSender { [weak self] words in self?.finish(words) }
        self.sender = sender
        beating = Task { [weak self] in
            do { try await sender.start(ticket: ticket) } catch {
                self?.finish((error as? ScreenSender.Stop)?.words ?? "Your screen couldn't connect. Check your internet and try again.")
                return
            }
            while !Task.isCancelled {
                ScreenShare.write(.running, String(Date().timeIntervalSince1970))
                sender.hush(ScreenShare.read(.hush) != nil)
                await sender.checkIn()
                try? await Task.sleep(nanoseconds: 1_000_000_000)
            }
        }
    }

    override func processSampleBuffer(_ buffer: CMSampleBuffer, with type: RPSampleBufferType) {
        switch type {
        case .video: sender?.show(buffer)
        case .audioApp: sender?.hear(buffer)
        // Your voice already goes out from the live itself.
        default: break
        }
    }

    override func broadcastFinished() { close() }

    private func close() {
        guard !ended else { return }
        ended = true
        beating?.cancel()
        ScreenShare.write(.running, nil)
        CFNotificationCenterRemoveEveryObserver(CFNotificationCenterGetDarwinNotifyCenter(), Unmanaged.passUnretained(self).toOpaque())
        sender?.close()
        sender = nil
    }

    /// Apple shows these words in a box, whatever the reason.
    private func finish(_ words: String) {
        DispatchQueue.main.async { [self] in
            guard !ended else { return }
            close()
            finishBroadcastWithError(NSError(domain: "Wontchange", code: 1, userInfo: [NSLocalizedDescriptionKey: words, NSLocalizedFailureReasonErrorKey: words]))
        }
    }

    private func listenForStop() {
        CFNotificationCenterAddObserver(CFNotificationCenterGetDarwinNotifyCenter(), Unmanaged.passUnretained(self).toOpaque(), { _, me, _, _, _ in
            guard let me else { return }
            Unmanaged<SampleHandler>.fromOpaque(me).takeUnretainedValue().finish("You stopped sharing your screen.")
        }, ScreenShare.stop, nil, .deliverImmediately)
    }
}
