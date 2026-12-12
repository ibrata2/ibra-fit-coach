import OSLog
import UIKit
import WebKit

@main final class AppDelegate: UIResponder, UIApplicationDelegate {}

final class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?
    private var app: CoachViewController?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession,
               options connectionOptions: UIScene.ConnectionOptions) {
        guard let scene = scene as? UIWindowScene else { return }
        let window = UIWindow(windowScene: scene)
        let app = CoachViewController()
        self.window = window
        self.app = app
        window.rootViewController = app
        window.makeKeyAndVisible()
    }

    // Don't leave personal photos visible in the iOS app-switcher preview.
    func sceneWillResignActive(_ scene: UIScene) { app?.setPrivacyCover(true) }
    func sceneDidBecomeActive(_ scene: UIScene) { app?.setPrivacyCover(false) }
}

final class CoachViewController: UIViewController, WKNavigationDelegate {
    private var webView: WKWebView?
    private let cover = UIView()
    private let background = UIColor(red: 16.0 / 255.0, green: 16.0 / 255.0,
                                     blue: 20.0 / 255.0, alpha: 1)
    private var allowedToStart = false
    private var filterToken: WKContentRuleList?
    override var preferredStatusBarStyle: UIStatusBarStyle { .lightContent }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = background
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .default()
        config.setURLSchemeHandler(BundledAppContent(), forURLScheme: BundledAppContent.scheme)
        config.preferences.javaScriptCanOpenWindowsAutomatically = false
        config.defaultWebpagePreferences.allowsContentJavaScript = true

        let nativeMarker = """
        Object.defineProperty(window, '__FITCOACH_NATIVE_PLATFORM__', {value: 'ios', configurable: false});
        document.addEventListener('DOMContentLoaded', function () {
          document.documentElement.dataset.nativePlatform = 'ios';
          const install = document.getElementById('install');
          if (install) { install.hidden = true; install.style.setProperty('display', 'none', 'important'); }
        }, {once: true});
        """
        config.userContentController.addUserScript(WKUserScript(
            source: nativeMarker, injectionTime: .atDocumentStart, forMainFrameOnly: true))

        let web = WKWebView(frame: .zero, configuration: config)
        webView = web
        web.navigationDelegate = self
        web.translatesAutoresizingMaskIntoConstraints = false
        web.backgroundColor = background
        web.scrollView.backgroundColor = background
        web.isOpaque = false
        web.allowsBackForwardNavigationGestures = false
        web.scrollView.contentInsetAdjustmentBehavior = .never
        view.addSubview(web)
        let layout = view.safeAreaLayoutGuide
        NSLayoutConstraint.activate([
            web.topAnchor.constraint(equalTo: layout.topAnchor),
            web.bottomAnchor.constraint(equalTo: layout.bottomAnchor),
            web.leadingAnchor.constraint(equalTo: layout.leadingAnchor),
            web.trailingAnchor.constraint(equalTo: layout.trailingAnchor)
        ])

        cover.backgroundColor = background
        cover.isUserInteractionEnabled = false
        cover.translatesAutoresizingMaskIntoConstraints = false
        cover.isHidden = true
        view.addSubview(cover)
        NSLayoutConstraint.activate([
            cover.topAnchor.constraint(equalTo: view.topAnchor),
            cover.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            cover.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            cover.trailingAnchor.constraint(equalTo: view.trailingAnchor)
        ])

        // Keep a separate native outbound block in addition to the bundled app's CSP.
        let rules = """
        [{"trigger":{"url-filter":"^https?[:]"},"action":{"type":"block"}}]
        """
        WKContentRuleListStore.default().compileContentRuleList(
            forIdentifier: "ibra-fit-coach-no-network-v1", encodedContentRuleList: rules
        ) { [weak self, weak web] list, _ in
            DispatchQueue.main.async {
                guard let self = self, let web = web else { return }
                if let list = list {
                    self.filterToken = list
                    web.configuration.userContentController.add(list)
                    self.allowedToStart = true
                    web.load(URLRequest(url: BundledAppContent.entry))
                } else {
                    self.showUnavailable("تعذّر تشغيل حماية الاتصال. أعد فتح التطبيق.")
                }
            }
        }
    }

    func setPrivacyCover(_ visible: Bool) {
        if isViewLoaded {
            cover.isHidden = !visible
            if visible { view.bringSubviewToFront(cover) }
        }
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard allowedToStart, action.targetFrame?.isMainFrame == true,
              let url = action.request.url,
              BundledAppContent.isBundled(url) else {
            decisionHandler(.cancel)
            return
        }
        decisionHandler(.allow)
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!,
                 withError error: Error) {
        if (error as NSError).code != NSURLErrorCancelled {
            showUnavailable("تعذّر فتح ملفات التطبيق. أعد فتح التطبيق.")
        }
    }

    #if DEBUG
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        guard ProcessInfo.processInfo.arguments.contains("--fitcoach-smoke") else { return }
        let readOnlyProbe = """
        if (window.__FITCOACH_NATIVE_PLATFORM__ !== 'ios' ||
            !document.getElementById('submit-plan')) throw new Error('App UI did not load');
        const planner = await import('./planner.mjs');
        if (typeof planner.buildPlan !== 'function') throw new Error('Planner did not load');
        const url = './vendor/mediapipe/wasm/vision_wasm_nosimd_internal.wasm';
        const response = await fetch(url, { cache: 'no-store' });
        if (!response.ok || response.headers.get('content-type') !== 'application/wasm') {
          throw new Error('Bundled WebAssembly MIME or response failed');
        }
        const bytes = await response.arrayBuffer();
        if (!WebAssembly.validate(bytes)) throw new Error('Bundled WebAssembly is invalid');
        const { detectPose, disposePoseEngine } = await import('./pose.mjs');
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 96;
        canvas.getContext('2d').fillRect(0, 0, 96, 96);
        const result = await detectPose(canvas, 'front');
        disposePoseEngine();
        if (result.status !== 'not-seen') throw new Error('Unexpected result on empty canvas');
        return 'PASS: native shell, planner module, bundled WASM MIME and local inference';
        """
        webView.callAsyncJavaScript(readOnlyProbe, arguments: [:], in: nil, in: .page) { result in
            let output: String
            switch result {
            case .success(let value): output = value as? String ?? "FAIL: unknown result"
            case .failure(let error): output = "FAIL: " + error.localizedDescription
            }
            os_log("%{public}@", output)
            let dir = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask).first
            if let file = dir?.appendingPathComponent("fitcoach-smoke.txt") {
                try? output.write(to: file, atomically: true, encoding: .utf8)
            }
        }
    }
    #endif

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        // Relaunching the renderer discards session-only photos.
        if allowedToStart { webView.load(URLRequest(url: BundledAppContent.entry)) }
    }

    private func showUnavailable(_ message: String) {
        let label = UILabel()
        label.text = message
        label.textAlignment = .center
        label.textColor = .white
        label.numberOfLines = 0
        label.translatesAutoresizingMaskIntoConstraints = false
        view.insertSubview(label, belowSubview: cover)
        NSLayoutConstraint.activate([
            label.leadingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.leadingAnchor, constant: 24),
            label.trailingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.trailingAnchor, constant: -24),
            label.centerYAnchor.constraint(equalTo: view.safeAreaLayoutGuide.centerYAnchor)
        ])
    }
}

final class BundledAppContent: NSObject, WKURLSchemeHandler {
    static let scheme = "ibrafitcoach"
    static let host = "localhost"
    static let entry = URL(string: "ibrafitcoach://localhost/index.html")!
    private let root = Bundle.main.resourceURL?.appendingPathComponent("Web", isDirectory: true)

    static func isBundled(_ url: URL) -> Bool {
        return url.scheme == scheme && url.host == host &&
            url.port == nil && url.user == nil && url.password == nil
    }

    func webView(_ webView: WKWebView, start urlSchemeTask: WKURLSchemeTask) {
        guard let url = urlSchemeTask.request.url, Self.isBundled(url),
              let root = root,
              ["GET", "HEAD"].contains(urlSchemeTask.request.httpMethod ?? "GET") else {
            urlSchemeTask.didFailWithError(URLError(.unsupportedURL))
            return
        }
        let path = url.path.isEmpty || url.path == "/" ? "/index.html" : url.path
        let pieces = path.split(separator: "/", omittingEmptySubsequences: true)
        guard pieces.allSatisfy({ $0 != "." && $0 != ".." && !$0.hasPrefix(".") && !$0.contains("\\") }) else {
            urlSchemeTask.didFailWithError(URLError(.noPermissionsToReadFile))
            return
        }
        let directory = root.standardizedFileURL.resolvingSymlinksInPath()
        let resource = directory.appendingPathComponent(pieces.joined(separator: "/"))
            .standardizedFileURL.resolvingSymlinksInPath()
        guard resource.path.hasPrefix(directory.path + "/"),
              let mime = Self.types[resource.pathExtension.lowercased()],
              let data = try? Data(contentsOf: resource, options: [.mappedIfSafe]) else {
            urlSchemeTask.didFailWithError(URLError(.fileDoesNotExist))
            return
        }
        let headers: [String: String] = [
            "Content-Type": mime,
            "Content-Length": String(data.count),
            "Cache-Control": "no-store",
            "Access-Control-Allow-Origin": "*",
            "X-Content-Type-Options": "nosniff"
        ]
        guard let response = HTTPURLResponse(url: url, statusCode: 200,
                                             httpVersion: "HTTP/1.1", headerFields: headers) else {
            urlSchemeTask.didFailWithError(URLError(.cannotParseResponse))
            return
        }
        urlSchemeTask.didReceive(response)
        if urlSchemeTask.request.httpMethod != "HEAD" { urlSchemeTask.didReceive(data) }
        urlSchemeTask.didFinish()
    }

    func webView(_ webView: WKWebView, stop urlSchemeTask: WKURLSchemeTask) {
        // Each response is synchronous; there are no queued callbacks to cancel.
    }

    private static let types: [String: String] = [
        "html": "text/html; charset=utf-8", "css": "text/css; charset=utf-8",
        "js": "text/javascript; charset=utf-8", "mjs": "text/javascript; charset=utf-8",
        "json": "application/json", "webmanifest": "application/manifest+json",
        "wasm": "application/wasm", "task": "application/octet-stream",
        "bin": "application/octet-stream", "tflite": "application/octet-stream",
        "data": "application/octet-stream", "onnx": "application/octet-stream",
        "png": "image/png", "jpg": "image/jpeg", "jpeg": "image/jpeg",
        "webp": "image/webp", "ico": "image/x-icon", "svg": "image/svg+xml",
        "woff2": "font/woff2", "txt": "text/plain; charset=utf-8"
    ]
}
