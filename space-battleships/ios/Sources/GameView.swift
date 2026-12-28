import SwiftUI
import UIKit
import WebKit

struct GameView: UIViewRepresentable {
    func makeCoordinator() -> GameBridge { GameBridge() }

    func makeUIView(context: Context) -> WKWebView {
        let bridge = context.coordinator
        let config = WKWebViewConfiguration()
        config.setURLSchemeHandler(bridge, forURLScheme: GameBridge.scheme)
        config.userContentController.addScriptMessageHandler(bridge, contentWorld: .page, name: "store")
        config.allowsInlineMediaPlayback = true

        #if DEBUG
        // simulator screenshots: SB_SCRIPT is run inside the page (tools/ios-shots.js)
        if let script = ProcessInfo.processInfo.environment["SB_SCRIPT"] {
            config.userContentController.addUserScript(
                WKUserScript(source: script, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        }
        #endif

        let web = WKWebView(frame: .zero, configuration: config)
        web.isOpaque = false
        web.backgroundColor = .clear
        web.scrollView.isScrollEnabled = false
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.uiDelegate = bridge
        web.navigationDelegate = bridge
        bridge.attach(web)
        web.load(URLRequest(url: GameBridge.startURL))
        UIApplication.shared.isIdleTimerDisabled = true
        return web
    }

    func updateUIView(_ web: WKWebView, context: Context) {}
}

/// Serves the bundled game files, answers the page's purchase requests, and
/// supplies the browser behaviour the page relies on (confirm, outside links).
@MainActor
final class GameBridge: NSObject {
    static let scheme = "game"

    static var startURL: URL {
        var url = "\(scheme)://app/index.html"
        #if DEBUG
        // simulator checks: SB_QUERY="auto=1&name=Tester" starts a battle by itself
        if let query = ProcessInfo.processInfo.environment["SB_QUERY"] { url += "?" + query }
        #endif
        return URL(string: url)!
    }

    private let store = Store()
    private weak var web: WKWebView?

    func attach(_ web: WKWebView) {
        self.web = web
        store.onChange = { [weak self] owned in
            self?.web?.evaluateJavaScript("window.PAYWALL && PAYWALL.ownedChanged(\(owned))", completionHandler: nil)
        }
        store.listen()
    }
}

extension GameBridge: WKURLSchemeHandler {
    private static let types = [
        "html": "text/html", "js": "text/javascript", "css": "text/css",
        "json": "application/json", "png": "image/png", "svg": "image/svg+xml"
    ]

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url,
              let root = Bundle.main.resourceURL?.appendingPathComponent("www").standardizedFileURL else {
            task.didFailWithError(URLError(.badURL))
            return
        }
        let file = root.appendingPathComponent(url.path).standardizedFileURL
        guard file.path.hasPrefix(root.path + "/"), let data = try? Data(contentsOf: file) else {
            task.didFailWithError(URLError(.fileDoesNotExist))
            return
        }
        let type = Self.types[file.pathExtension.lowercased()] ?? "application/octet-stream"
        let headers = [
            "Content-Type": type.hasPrefix("text/") ? type + "; charset=utf-8" : type,
            "Content-Length": String(data.count),
            "Cache-Control": "no-store"
        ]
        task.didReceive(HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: headers)!)
        task.didReceive(data)
        task.didFinish()
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}
}

extension GameBridge: WKScriptMessageHandlerWithReply {
    /// The page calls webkit.messageHandlers.store.postMessage("product" | "buy" | "restore").
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage,
                               replyHandler: @escaping @MainActor @Sendable (Any?, String?) -> Void) {
        let command = message.body as? String
        Task { @MainActor in
            switch command {
            case "product": replyHandler(await store.describe(), nil)
            case "buy": replyHandler(await store.buy(), nil)
            case "restore": replyHandler(await store.restore(), nil)
            default: replyHandler(nil, "unknown command")
            }
        }
    }
}

extension GameBridge: WKUIDelegate, WKNavigationDelegate {
    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo,
                 completionHandler: @escaping @MainActor @Sendable (Bool) -> Void) {
        guard let presenter = webView.window?.rootViewController, presenter.presentedViewController == nil else {
            completionHandler(false)
            return
        }
        let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "Cancel", style: .cancel) { _ in completionHandler(false) })
        alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler(true) })
        presenter.present(alert, animated: true)
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping @MainActor @Sendable (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url, url.scheme != Self.scheme else {
            decisionHandler(.allow)
            return
        }
        if url.scheme == "https" || url.scheme == "mailto" { UIApplication.shared.open(url) }
        decisionHandler(.cancel)
    }

    /// iOS can end the web process under memory pressure: start again (the page rejoins its battle).
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        webView.load(URLRequest(url: Self.startURL))
    }
}
