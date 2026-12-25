import { Capacitor } from "@capacitor/core";

export const WEB_APP_URL = "https://elelany-messenger.netlify.app";

/** True inside the iPhone and Android apps, false on the website and desktop. */
export const isPhoneApp = Capacitor.isNativePlatform();

export const phoneStoreName = Capacitor.getPlatform() === "ios" ? "the App Store" : "Google Play";

/** Running from the website itself. The desktop and phone apps load the same
 *  files from inside the app, at addresses nobody else can open. */
export const isWebsite = !isPhoneApp && window.location.protocol.startsWith("http");

/** The chat list and the open chat take turns on the screen (below Tailwind's md). */
export const onPhoneLayout = () => window.matchMedia("(max-width: 767px)").matches;

/** Without a mouse nothing can be found by hovering over it. The opposite of the
 *  condition Tailwind puts around hover styles, and the same as `touch:`. */
export const onTouchScreen = () => !window.matchMedia("(hover: hover) and (pointer: fine)").matches;

/** The address to put in links other people or emails will open. */
export const publicAppUrl = isWebsite ? window.location.origin : WEB_APP_URL;
