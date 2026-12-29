import { useSyncExternalStore } from "react";
import { Capacitor } from "@capacitor/core";
import type { TextKey } from "./language";

export const WEB_APP_URL = "https://elelany-messenger.netlify.app";

/** True inside the iPhone and Android apps, false on the website and desktop. */
export const isPhoneApp = Capacitor.isNativePlatform();

export const isAndroidApp = Capacitor.getPlatform() === "android";

/** Where new versions come from, for the phone apps' settings. Both are test versions for now. Change this once they are in the stores. */
export const phoneUpdatesText: TextKey = Capacitor.getPlatform() === "ios" ? "Updates come from TestFlight." : "Test version. New ones are sent to you.";

/** Running from the website itself. The desktop and phone apps load the same
 *  files from inside the app, at addresses nobody else can open. */
export const isWebsite = !isPhoneApp && window.location.protocol.startsWith("http");

const phoneLayout = window.matchMedia("(max-width: 767px)");

/** The chat list and the open chat take turns on the screen (below Tailwind's md). */
export const onPhoneLayout = () => phoneLayout.matches;

const watchPhoneLayout = (onChange: () => void) => {
  phoneLayout.addEventListener("change", onChange);
  return () => phoneLayout.removeEventListener("change", onChange);
};

/** The same for what is drawn: it follows when a phone is turned or a window made smaller. */
export const usePhoneLayout = () => useSyncExternalStore(watchPhoneLayout, onPhoneLayout);

/** Without a mouse nothing can be found by hovering over it. The opposite of the
 *  condition Tailwind puts around hover styles, and the same as `touch:`. */
export const onTouchScreen = () => !window.matchMedia("(hover: hover) and (pointer: fine)").matches;

/** The address to put in links other people or emails will open. */
export const publicAppUrl = isWebsite ? window.location.origin : WEB_APP_URL;
