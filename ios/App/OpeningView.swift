import UIKit
import WebKit

/// The intro, played from inside the app the moment it opens, while the site loads underneath.
/// It's the site's own intro: intro.css and intro-show.js come from src/lib (see project.yml), so a change there changes both.
final class OpeningView: UIView {
    /// The first dots are on screen.
    var began: () -> Void = {}
    /// Fades by itself, then calls this.
    var ended: () -> Void = {}
    private(set) var isOver = false
    private var shown = false, siteReady = false
    private var waiting: [CheckedContinuation<Void, Never>] = []
    private lazy var web: WKWebView = {
        let setup = WKWebViewConfiguration()
        setup.websiteDataStore = .nonPersistent()
        setup.userContentController.add(Ear { [weak self] in self?.heard($0) }, name: "intro")
        let view = WKWebView(frame: bounds, configuration: setup)
        view.isOpaque = false
        view.backgroundColor = .clear
        view.scrollView.backgroundColor = .clear
        view.scrollView.isScrollEnabled = false
        view.scrollView.contentInsetAdjustmentBehavior = .never
        view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        view.navigationDelegate = self
        return view
    }()

    static func page(_ files: Bundle = .main) -> String? {
        func read(_ name: String, _ kind: String) -> String? { files.url(forResource: name, withExtension: kind).flatMap { try? String(contentsOf: $0, encoding: .utf8) } }
        guard let css = read("intro", "css"), let show = read("intro-show", "js") else { return nil }
        return """
        <!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><style>html,body{margin:0;background:transparent}\(css)</style></head>
        <body><div id="wc-intro" hidden><canvas></canvas><div><h1></h1><p>A safe, kind place for friends.</p></div></div><script>\(show)</script>
        <script>const say=(word)=>webkit.messageHandlers.intro.postMessage(word);requestAnimationFrame(()=>requestAnimationFrame(()=>say("shown")));wcIntro.after(()=>say("done"));</script></body></html>
        """
    }

    func play() {
        backgroundColor = .white // the same as the launch screen, until the first letters are drawn
        isAccessibilityElement = true
        accessibilityLabel = "Wontchange"
        guard let page = Self.page() else { return end() }
        addSubview(web)
        web.loadHTMLString(page, baseURL: Site.home)
        // The intro lets everybody in after 12 seconds by itself. This is for when it never started.
        DispatchQueue.main.asyncAfter(deadline: .now() + 15) { [weak self] in self?.end() }
    }

    /// The site has something to show, so the intro can end once it has played.
    func ready() {
        siteReady = true
        if shown, !isOver { web.evaluateJavaScript("wcIntro.ready()") }
    }

    /// Returns when the intro is out of the way.
    func finished() async {
        if isOver { return }
        await withCheckedContinuation { waiting.append($0) }
    }

    private func heard(_ word: String) {
        if word == "shown" {
            shown = true
            backgroundColor = .clear // so the site shows through while it fades
            if siteReady { ready() }
            began()
        } else if word == "done" { end() }
    }

    private func end() {
        if isOver { return }
        isOver = true
        web.configuration.userContentController.removeScriptMessageHandler(forName: "intro")
        removeFromSuperview()
        waiting.forEach { $0.resume() }
        waiting = []
        ended()
    }
}

extension OpeningView: WKNavigationDelegate {
    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) { end() }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) { end() }
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { end() }
}

/// A page keeps hold of whoever listens to it. This stands in between, so the intro can be let go.
private final class Ear: NSObject, WKScriptMessageHandler {
    private let heard: (String) -> Void
    init(_ heard: @escaping (String) -> Void) { self.heard = heard }
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) { heard(message.body as? String ?? "") }
}
