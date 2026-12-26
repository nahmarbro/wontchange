import ReplayKit
import UIKit

/// Opens Apple's "Start Broadcast" sheet with Wontchange picked. Nothing is recorded until the person taps it there.
@MainActor
enum ScreenButton {
    static func start(ticket: String, in view: UIView) -> Bool {
        guard !ticket.isEmpty, ScreenShare.write(.ticket, ticket) else { return false }
        let picker = RPSystemBroadcastPickerView(frame: CGRect(x: -100, y: -100, width: 44, height: 44))
        picker.preferredExtension = ScreenShare.recorder
        picker.showsMicrophoneButton = false
        view.addSubview(picker)
        // Apple only offers this as a button of its own, so press it for them.
        guard let button = picker.subviews.compactMap({ $0 as? UIButton }).first else { picker.removeFromSuperview(); return false }
        button.sendActions(for: .allEvents)
        DispatchQueue.main.asyncAfter(deadline: .now() + 2) { picker.removeFromSuperview() }
        return true
    }

    static func stop() {
        CFNotificationCenterPostNotification(CFNotificationCenterGetDarwinNotifyCenter(), CFNotificationName(ScreenShare.stop), nil, nil, true)
    }

    static var isOn: Bool { ScreenShare.isFresh(ScreenShare.read(.running)) }
}
