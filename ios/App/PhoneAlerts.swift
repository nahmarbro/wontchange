import UIKit
import UserNotifications

/// Asks for permission to send alerts, and gets this phone's address from Apple.
@MainActor
final class PhoneAlerts {
    static let shared = PhoneAlerts()
    private var token: String?
    private var waiting: [CheckedContinuation<String?, Never>] = []

    /// In the words web pages already use: "granted", "denied" or "default".
    func state() async -> [String: Any] {
        let settings = await UNUserNotificationCenter.current().notificationSettings()
        switch settings.authorizationStatus {
        case .authorized, .provisional, .ephemeral:
            let address = await address()
            return ["permission": "granted", "token": address ?? NSNull()]
        case .denied: return ["permission": "denied", "token": NSNull()]
        default: return ["permission": "default", "token": NSNull()]
        }
    }

    func ask() async -> [String: Any] {
        _ = try? await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound, .badge])
        return await state()
    }

    func test() async throws {
        let content = UNMutableNotificationContent()
        content.title = "Wontchange"
        content.body = "Notifications are working on this phone."
        content.sound = .default
        try await UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: "test", content: content, trigger: nil))
    }

    private func address() async -> String? {
        if let token { return token }
        return await withCheckedContinuation { next in
            waiting.append(next)
            guard waiting.count == 1 else { return }
            UIApplication.shared.registerForRemoteNotifications()
            // Without a connection Apple may never answer.
            Task { try? await Task.sleep(nanoseconds: 10_000_000_000); self.finish(self.token) }
        }
    }

    func finish(_ value: String?) {
        if let value { token = value }
        let all = waiting
        waiting = []
        all.forEach { $0.resume(returning: value) }
    }
}
