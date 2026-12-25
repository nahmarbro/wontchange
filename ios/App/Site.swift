import Foundation

/// Where the app lives on the web, and which links stay inside the app.
enum Site {
    /// app.wontchange.com only forwards here and drops the rest of the link, so the app goes straight to it.
    /// Change this one line if the site ever moves.
    static let home = URL(string: "https://wontchange.senzsenz259.workers.dev/")!

    enum Where: Equatable { case inside, browser, phone, nowhere }

    static func place(for url: URL) -> Where {
        switch url.scheme?.lowercased() {
        case "https", "http": return isOurs(url) ? .inside : .browser
        case "about", "blob", "data": return .inside
        case "mailto", "tel", "sms": return .phone
        default: return .nowhere
        }
    }

    static func isOurs(_ url: URL) -> Bool {
        url.scheme?.lowercased() == "https" && url.host?.lowercased() == home.host && url.port == nil
    }

    /// A page from an alert or a Home Screen shortcut. Anything that isn't a plain path on our own site is refused.
    static func page(_ path: String) -> URL? {
        guard path.hasPrefix("/"), !path.hasPrefix("//"), !path.contains("\\"),
              let url = URL(string: path, relativeTo: home)?.absoluteURL, isOurs(url) else { return nil }
        return url
    }
}
