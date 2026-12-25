import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import InstallPrompt from "./InstallPrompt";
import { isPhoneApp, isWebsite } from "./platform";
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

// An iPhone otherwise zooms in on every small text field, with no way back out.
// In Safari two fingers still zoom: it keeps this limit only for its own zooming.
if (isPhoneApp || /iPhone|iPod/.test(navigator.userAgent)) {
  document.querySelector<HTMLMetaElement>('meta[name="viewport"]')!.content += ", maximum-scale=1";
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
    {isPhoneApp ? null : <InstallPrompt />}
  </StrictMode>
);
