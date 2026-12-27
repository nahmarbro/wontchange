import SafariServices
import UIKit
import WebKit

/// Shows Wontchange, and does the parts a web page can't do by itself.
final class WebController: UIViewController {
    private lazy var web: WKWebView = {
        let setup = WKWebViewConfiguration()
        setup.allowsInlineMediaPlayback = true
        setup.mediaTypesRequiringUserActionForPlayback = []
        setup.allowsPictureInPictureMediaPlayback = true
        setup.applicationNameForUserAgent = "Mobile/15E148 WontchangeApp/5"
        setup.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "wontchange")
        let view = WKWebView(frame: .zero, configuration: setup)
        view.navigationDelegate = self
        view.uiDelegate = self
        view.allowsBackForwardNavigationGestures = true
        view.isOpaque = false
        view.backgroundColor = UIColor(named: "Night")
        view.scrollView.backgroundColor = UIColor(named: "Night")
        // The page already leaves room for the notch.
        view.scrollView.contentInsetAdjustmentBehavior = .never
        return view
    }()
    private let opening = OpeningView()
    private lazy var voice: AppVoice = {
        let voice = AppVoice()
        voice.tell = { [weak self] note in self?.web.evaluateJavaScript("window.wcAppVoice&&window.wcAppVoice(\(note))") }
        return voice
    }()
    private let spinner = UIActivityIndicatorView(style: .large)
    private lazy var offline = OfflineView { [weak self] in self?.load(self?.wanted ?? Site.home) }
    private var wanted = Site.home
    private var begun = false
    private var saved: [ObjectIdentifier: URL] = [:]

    override var preferredStatusBarStyle: UIStatusBarStyle { opening.isOver ? .lightContent : .darkContent }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor(named: "Night")
        for part in [web, offline] as [UIView] {
            part.translatesAutoresizingMaskIntoConstraints = false
            view.addSubview(part)
            NSLayoutConstraint.activate([
                part.topAnchor.constraint(equalTo: view.topAnchor), part.bottomAnchor.constraint(equalTo: view.bottomAnchor),
                part.leadingAnchor.constraint(equalTo: view.leadingAnchor), part.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            ])
        }
        spinner.color = .white
        spinner.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(spinner)
        NSLayoutConstraint.activate([spinner.centerXAnchor.constraint(equalTo: view.centerXAnchor), spinner.centerYAnchor.constraint(equalTo: view.centerYAnchor)])
        offline.isHidden = true
        opening.frame = view.bounds
        opening.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        opening.ended = { [weak self] in self?.setNeedsStatusBarAppearanceUpdate() }
        view.addSubview(opening)
        // The intro goes first, so loading the site doesn't make it stutter. It's never held up for more than a second.
        opening.began = { [weak self] in self?.begin() }
        opening.play()
        DispatchQueue.main.asyncAfter(deadline: .now() + 1) { [weak self] in self?.begin() }
    }

    /// Opens a page from an alert or a shortcut.
    func open(_ path: String) {
        guard let url = Site.page(path) else { return }
        wanted = url
        if begun { load(url) }
    }

    private func begin() {
        if begun { return }
        begun = true
        load(wanted)
    }

    private func load(_ url: URL) {
        wanted = url
        offline.isHidden = true
        spinner.startAnimating()
        web.load(URLRequest(url: url, timeoutInterval: 30))
    }

    private func failed(_ error: Error) {
        spinner.stopAnimating()
        let code = (error as NSError).code
        // Going somewhere else before a page finished, or a link that turned into a download, isn't a problem.
        if code == NSURLErrorCancelled || (error as NSError).domain == "WebKitErrorDomain" { return }
        offline.isHidden = false
        opening.ready()
    }

    private func leave(to url: URL) {
        switch Site.place(for: url) {
        case .inside: load(url)
        case .browser: present(SFSafariViewController(url: url), animated: true)
        case .phone: UIApplication.shared.open(url)
        case .nowhere: break
        }
    }
}

extension WebController: WKNavigationDelegate {
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction) async -> WKNavigationActionPolicy {
        if action.shouldPerformDownload { return .download }
        guard let url = action.request.url else { return .cancel }
        // Players from YouTube, Spotify and SoundCloud sit inside our pages. Only whole pages get sent out.
        if let frame = action.targetFrame, !frame.isMainFrame { return .allow }
        if action.targetFrame == nil { return .allow } // createWebViewWith decides
        if Site.place(for: url) == .inside { return .allow }
        leave(to: url)
        return .cancel
    }

    func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) {
        // A fresh page knows nothing about the old one's live.
        voice.close()
        offline.isHidden = true
        if let url = webView.url { wanted = url }
    }
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        spinner.stopAnimating()
        // The page says when it's drawn ("opened"). This is for pages that don't.
        DispatchQueue.main.asyncAfter(deadline: .now() + 3) { [weak self] in self?.opening.ready() }
    }
    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) { failed(error) }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) { failed(error) }
    /// The phone closes the page when it runs out of memory. Coming back to a blank screen is worse than a reload.
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { voice.close(); load(wanted) }

    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) { download.delegate = self }
}

extension WebController: WKUIDelegate {
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        // Only a tap opens something. An ad inside a player can't.
        if let url = action.request.url, action.navigationType == .linkActivated || action.sourceFrame.isMainFrame { leave(to: url) }
        return nil
    }

    /// The phone still asks once. This only stops the page from asking again every time.
    func webView(_ webView: WKWebView, decideMediaCapturePermissionsFor origin: WKSecurityOrigin, initiatedBy frame: WKFrameInfo, type: WKMediaCaptureType) async -> WKPermissionDecision {
        frame.isMainFrame && origin.protocol == "https" && origin.host == Site.home.host ? .grant : .deny
    }

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo) async {
        _ = await ask(message, cancel: false)
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo) async -> Bool {
        await ask(message, cancel: true)
    }

    private func ask(_ message: String, cancel: Bool) async -> Bool {
        guard presentedViewController == nil, view.window != nil else { return false }
        return await withCheckedContinuation { answer in
            let box = UIAlertController(title: nil, message: message, preferredStyle: .alert)
            if cancel { box.addAction(UIAlertAction(title: "Cancel", style: .cancel) { _ in answer.resume(returning: false) }) }
            box.addAction(UIAlertAction(title: "OK", style: .default) { _ in answer.resume(returning: true) })
            present(box, animated: true)
        }
    }
}

/// "Save picture" opens the phone's share sheet with the file.
extension WebController: WKDownloadDelegate {
    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename name: String) async -> URL? {
        let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        let file = folder.appendingPathComponent((name as NSString).lastPathComponent)
        saved[ObjectIdentifier(download)] = file
        return file
    }

    func downloadDidFinish(_ download: WKDownload) {
        guard let file = saved.removeValue(forKey: ObjectIdentifier(download)) else { return }
        let sheet = UIActivityViewController(activityItems: [file], applicationActivities: nil)
        sheet.completionWithItemsHandler = { _, _, _, _ in try? FileManager.default.removeItem(at: file.deletingLastPathComponent()) }
        present(sheet, animated: true)
    }

    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        saved.removeValue(forKey: ObjectIdentifier(download))
    }
}

/// What a page can ask for. The other half is src/lib/native.ts.
extension WebController: WKScriptMessageHandlerWithReply {
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) async -> (Any?, String?) {
        guard message.frameInfo.isMainFrame, message.frameInfo.securityOrigin.host == Site.home.host,
              let act = (message.body as? [String: Any])?["act"] as? String else { return (nil, "Not allowed") }
        switch act {
        case "opened":
            // The answer tells the page the intro is over.
            opening.ready()
            await opening.finished()
            return (NSNull(), nil)
        case "alerts": return (await PhoneAlerts.shared.state(), nil)
        case "askAlerts": return (await PhoneAlerts.shared.ask(), nil)
        case "testAlert":
            do { try await PhoneAlerts.shared.test(); return (NSNull(), nil) } catch { return (nil, "Your phone couldn't show it.") }
        case "buzz":
            UINotificationFeedbackGenerator().notificationOccurred(.success)
            return (NSNull(), nil)
        case "share":
            let ticket = (message.body as? [String: Any])?["ticket"] as? String ?? ""
            return ScreenButton.start(ticket: ticket, in: view) ? (NSNull(), nil) : (nil, "Your phone couldn't open screen sharing. Try again.")
        case "stopShare":
            ScreenButton.stop()
            return (NSNull(), nil)
        case "shareSound":
            let on = (message.body as? [String: Any])?["on"] as? Bool ?? true
            return ScreenShare.write(.hush, on ? nil : "1") ? (NSNull(), nil) : (nil, "Your phone couldn't change the sound. Try again.")
        case "sharing": return (ScreenButton.isOn, nil)
        case let sound where sound.hasPrefix("voice"):
            do { return (try await voice.handle(sound, message.body as? [String: Any] ?? [:]), nil) }
            catch { return (nil, (error as? AppVoice.Trouble)?.words ?? "The live's sound had a problem. Try again.") }
        default: return (nil, "Update Wontchange to use this.")
        }
    }
}

/// Shown instead of a blank page when there's no connection.
final class OfflineView: UIView {
    init(retry: @escaping () -> Void) {
        super.init(frame: .zero)
        backgroundColor = UIColor(named: "Night")
        let title = UILabel(), words = UILabel()
        title.text = "You're offline"
        title.font = .preferredFont(forTextStyle: .largeTitle)
        words.text = "Wontchange couldn't load. Check your connection and try again."
        words.font = .preferredFont(forTextStyle: .body)
        words.textColor = .secondaryLabel
        for label in [title, words] { label.numberOfLines = 0; label.textAlignment = .center; label.adjustsFontForContentSizeCategory = true }
        var look = UIButton.Configuration.filled()
        look.title = "Try again"
        look.cornerStyle = .capsule
        look.baseBackgroundColor = .white
        look.baseForegroundColor = .black
        look.contentInsets = .init(top: 14, leading: 28, bottom: 14, trailing: 28)
        let button = UIButton(configuration: look, primaryAction: UIAction { _ in retry() })
        let stack = UIStackView(arrangedSubviews: [title, words, button])
        stack.axis = .vertical
        stack.alignment = .center
        stack.spacing = 16
        stack.translatesAutoresizingMaskIntoConstraints = false
        addSubview(stack)
        NSLayoutConstraint.activate([
            stack.centerYAnchor.constraint(equalTo: centerYAnchor),
            stack.leadingAnchor.constraint(equalTo: layoutMarginsGuide.leadingAnchor, constant: 16),
            stack.trailingAnchor.constraint(equalTo: layoutMarginsGuide.trailingAnchor, constant: -16),
        ])
    }

    required init?(coder: NSCoder) { fatalError("Not used") }
}
