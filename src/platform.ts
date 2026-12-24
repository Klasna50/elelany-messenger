import { Capacitor } from "@capacitor/core";

export const WEB_APP_URL = "https://elelany-messenger.netlify.app";

/** True inside the iPhone and Android apps, false on the website and desktop. */
export const isPhoneApp = Capacitor.isNativePlatform();

export const phoneStoreName = Capacitor.getPlatform() === "ios" ? "the App Store" : "Google Play";

/** Running from the website itself. The desktop and phone apps load the same
 *  files from inside the app, at addresses nobody else can open. */
export const isWebsite = !isPhoneApp && window.location.protocol.startsWith("http");

/** The address to put in links other people or emails will open. */
export const publicAppUrl = isWebsite ? window.location.origin : WEB_APP_URL;
