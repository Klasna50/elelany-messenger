import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import InstallPrompt from "./InstallPrompt";
import { startAppearance } from "./appearance";
import { startChatBackground } from "./chatBackground";
import { startLanguage } from "./language";
import { isAndroidApp, isPhoneApp, isWebsite } from "./platform";
import "./index.css";

// Register the service worker only on the web. The Electron desktop build is
// served over file://, where service workers don't apply and registering one
// throws; the desktop app already updates itself through electron-updater. The
// phone apps carry their files with them and update through the stores.
if (isWebsite) {
  import("virtual:pwa-register")
    .then(({ registerSW }) => registerSW({ immediate: true }))
    .catch(() => undefined);
}

const onAndroid = /Android/.test(navigator.userAgent);
document.documentElement.toggleAttribute("data-android", onAndroid);
document.documentElement.toggleAttribute("data-iphone-app", isPhoneApp && !isAndroidApp);

const viewport = document.querySelector<HTMLMetaElement>('meta[name="viewport"]')!;

// An iPhone otherwise zooms in on every small text field, with no way back out.
// In Safari two fingers still zoom: it keeps this limit only for its own zooming.
if (isPhoneApp || /iPhone|iPod/.test(navigator.userAgent)) viewport.content += ", maximum-scale=1";

// In Android's browsers the keyboard then makes the page shorter, as it does in the
// phone apps. Not for iPhones: they learn this with iOS 27.3, and in its beta a text
// field stays behind the keyboard that way (webkit.org/b/259770).
if (!isPhoneApp && onAndroid) viewport.content += ", interactive-widget=resizes-content";

startAppearance();
void startChatBackground();

// The language first, or the app would start in English and then change.
void startLanguage().then(() =>
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <App />
      {isPhoneApp ? null : <InstallPrompt />}
    </StrictMode>
  )
);
