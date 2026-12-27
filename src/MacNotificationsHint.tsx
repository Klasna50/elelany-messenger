import { useState } from "react";
import { t } from "./language";
import { hasMacNotifications, openMacNotificationSettings } from "./macNotifications";

const SEEN_KEY = "elelany-mac-notifications-hint";

/**
 * Shown once. A Mac asks only one time, with a small notice that is easily missed,
 * and until it is answered it shows neither notifications nor the number on the icon.
 */
export default function MacNotificationsHint() {
  const [seen, setSeen] = useState(() => {
    try {
      return window.localStorage.getItem(SEEN_KEY) === "1";
    } catch {
      return false;
    }
  });
  if (!hasMacNotifications || seen) return null;

  const close = () => {
    setSeen(true);
    try {
      window.localStorage.setItem(SEEN_KEY, "1");
    } catch {
      // Without storage it comes back at the next start.
    }
  };

  return (
    <div className="elelany-lato fixed right-4 top-12 z-[9999] w-[360px] rounded-2xl border border-orange-100 bg-white/95 p-4 shadow-2xl backdrop-blur">
      <div className="text-[14px] font-semibold text-slate-900">{t("Notifications")}</div>
      <div className="mt-0.5 text-[13px] leading-snug text-slate-500">
        {t("For messages, reactions and calls. Your Mac's settings must allow them, also for the number on the icon.")}
      </div>
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          className="flex-1 rounded-xl bg-orange-300 px-3 py-2 text-[14px] font-semibold text-white hover:bg-orange-400"
          onClick={() => {
            openMacNotificationSettings();
            close();
          }}
        >
          {t("Allow")}
        </button>
        <button type="button" className="rounded-xl px-3 py-2 text-[14px] font-semibold text-slate-500 hover:bg-slate-100" onClick={close}>
          {t("Later")}
        </button>
      </div>
    </div>
  );
}
