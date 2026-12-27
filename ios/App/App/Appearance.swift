import Capacitor
import UIKit

/// Light, dark or like the phone, as chosen in the app's settings (src/appearance.ts). The keyboard, the
/// menus and "prefers-color-scheme" in the page follow it. It is saved here too, for the next start.
@objc(Appearance)
final class Appearance: CAPInstancePlugin, CAPBridgedPlugin {
    let identifier = "Appearance"
    let jsName = "Appearance"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "set", returnType: CAPPluginReturnPromise)
    ]

    private static let saved = "appearance"

    static var style: UIUserInterfaceStyle {
        switch UserDefaults.standard.string(forKey: saved) {
        case "light": return .light
        case "dark": return .dark
        default: return .unspecified
        }
    }

    /// Behind the page until it is there. The dark one is the ground in src/index.css.
    static let background = UIColor { traits in
        traits.userInterfaceStyle == .dark
            ? UIColor(red: 17 / 255, green: 23 / 255, blue: 29 / 255, alpha: 1)
            : UIColor(red: 255 / 255, green: 247 / 255, blue: 237 / 255, alpha: 1)
    }

    static func apply(to controller: UIViewController?) {
        controller?.overrideUserInterfaceStyle = style
        controller?.view.window?.overrideUserInterfaceStyle = style
    }

    @objc func set(_ call: CAPPluginCall) {
        UserDefaults.standard.set(call.getString("appearance"), forKey: Appearance.saved)
        DispatchQueue.main.async {
            Appearance.apply(to: self.bridge?.viewController)
            call.resolve()
        }
    }
}
