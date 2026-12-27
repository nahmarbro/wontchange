import Foundation
import Security

/// What the app and its screen recorder both need. They run separately, and this is how they pass notes.
enum ScreenShare {
    static let recorder = "com.wontchange.app.screen"
    /// Tells a running recorder to stop.
    static let stop = "com.wontchange.app.screen.stop" as CFString
    private static let group = "RKV7ABKX49.com.wontchange.shared"

    enum Note: String { case ticket, running, /** There while the sound is off. */ hush }

    /// Kept in the phone's keychain, in a spot only these two can open.
    private static func place(_ note: Note) -> [CFString: Any] {
        [kSecClass: kSecClassGenericPassword, kSecAttrService: "screen-share", kSecAttrAccount: note.rawValue, kSecAttrAccessGroup: group]
    }

    @discardableResult
    static func write(_ note: Note, _ value: String?) -> Bool {
        SecItemDelete(place(note) as CFDictionary)
        guard let value else { return true }
        var item = place(note)
        item[kSecValueData] = Data(value.utf8)
        item[kSecAttrAccessible] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        return SecItemAdd(item as CFDictionary, nil) == errSecSuccess
    }

    static func read(_ note: Note) -> String? {
        var query = place(note), found: CFTypeRef?
        query[kSecReturnData] = true
        guard SecItemCopyMatching(query as CFDictionary, &found) == errSecSuccess, let data = found as? Data else { return nil }
        return String(data: data, encoding: .utf8)
    }

    /// The recorder writes the time every couple of seconds. If it crashes, the note simply goes stale.
    static func isFresh(_ note: String?, now: Date = Date()) -> Bool {
        guard let note, let at = TimeInterval(note) else { return false }
        return abs(now.timeIntervalSince1970 - at) < 7
    }
}
