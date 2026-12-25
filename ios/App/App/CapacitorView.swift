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
    private var pageStays: NSKeyValueObservation?

    override func capacitorDidLoad() {
        webView?.allowsBackForwardNavigationGestures = true
        // When the keyboard comes up, WebKit pushes the whole page out of the screen and puts it back a moment
        // later. Only parts of the page ever scroll, never the page itself.
        pageStays = webView?.scrollView.observe(\.contentOffset) { page, _ in
            MainActor.assumeIsolated {
                if page.contentOffset.y != 0 { page.contentOffset.y = 0 }
            }
        }
    }
}
