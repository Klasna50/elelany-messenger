import SwiftUI
import Capacitor

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        SwipingViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}

/// Swiping in from the left edge goes back and from the right edge forward, as in Safari.
final class SwipingViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        webView?.allowsBackForwardNavigationGestures = true
        bridge?.registerPluginInstance(PhoneNotifications.shared)
        bridge?.registerPluginInstance(Appearance())

        Appearance.apply(to: self)
        webView?.backgroundColor = Appearance.background
        webView?.scrollView.backgroundColor = Appearance.background

        // When the keyboard goes, the page is not drawn yet where it was. What shows there from now on is the
        // page's own ground (src/index.css): with no colour from here, the web view looks for it by itself.
        NotificationCenter.default.addObserver(forName: UIResponder.keyboardWillShowNotification, object: nil, queue: .main) { [weak self] _ in
            self?.webView?.scrollView.backgroundColor = nil
        }
    }

    /// Only now there is a window, which the keyboard goes by.
    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        Appearance.apply(to: self)
    }
}
