import SwiftUI
import UIKit
import WebKit

/// Temporary: a bare web view with the same swipe setting as the app, to tell the app's faults from the walk's.
@main
final class AppDelegate: UIResponder, UIApplicationDelegate {
    var window: UIWindow?

    func application(_ application: UIApplication, didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        window = UIWindow(frame: UIScreen.main.bounds)
        window?.rootViewController = ProcessInfo.processInfo.arguments.contains("swiftui")
            ? UIHostingController(rootView: Host().ignoresSafeArea(.container))
            : ReferenceController()
        window?.makeKeyAndVisible()
        return true
    }
}

struct Host: UIViewControllerRepresentable {
    func makeUIViewController(context: Context) -> ReferenceController { ReferenceController() }
    func updateUIViewController(_ controller: ReferenceController, context: Context) {}
}

final class ReferenceController: UIViewController {
    override func loadView() {
        let configuration = WKWebViewConfiguration()
        configuration.setURLSchemeHandler(Page(), forURLScheme: "reference")
        let web = WKWebView(frame: .zero, configuration: configuration)
        web.allowsBackForwardNavigationGestures = true
        web.load(URLRequest(url: URL(string: "reference://localhost/")!))
        view = web
        DispatchQueue.main.asyncAfter(deadline: .now() + 3) {
            let names = (web.gestureRecognizers ?? []).map { "\(type(of: $0))\($0.isEnabled ? "" : " off")" }
            web.evaluateJavaScript("log('\(names.joined(separator: "<br>"))')")
        }
    }
}

final class Page: NSObject, WKURLSchemeHandler {
    let html = """
    <!doctype html><meta name="viewport" content="width=device-width, initial-scale=1">
    <body style="margin:0;padding-top:70px;height:100vh;font:40px sans-serif;text-align:center"><div id="step"></div>
    <div id="lines" style="font-size:15px;line-height:19px"></div>
    <script>
      const number = () => (history.state || {}).number || 0;
      const show = () => { step.textContent = 'step ' + number(); };
      const log = (text) => { lines.innerHTML += text + '<br>'; };
      addEventListener('click', () => { history.pushState({ number: number() + 1 }, ''); show(); });
      addEventListener('popstate', () => { show(); log('popstate'); });
      for (const name of ['touchstart', 'touchend', 'touchcancel'])
        addEventListener(name, (event) => log(name + ' ' + Math.round(event.changedTouches[0].clientX)), { passive: true });
      show();
    </script>
    """

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        let data = Data(html.utf8)
        task.didReceive(URLResponse(url: task.request.url!, mimeType: "text/html", expectedContentLength: data.count, textEncodingName: "utf-8"))
        task.didReceive(data)
        task.didFinish()
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}
}
