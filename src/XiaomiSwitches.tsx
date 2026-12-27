import { useState } from "react";
import { t } from "./language";
import { openAppSettings, openNotificationSettings } from "./phoneNotifications";

// A Xiaomi phone puts the notifications of a new app into its list and leaves it at
// that: no banner, nothing on the lock screen, no number on the icon. It also lets a
// closed app sleep. No app can change this or find out how it is set, so these name
// the switches and open the right page of the phone's settings.

const HIDDEN_UNTIL_KEY = "elelany-xiaomi-hint-hidden-until";
const DAY_MS = 24 * 3_600_000;

/** For the settings. */
export function XiaomiSwitches() {
  const switches = [
    { what: t("Banner and number on the icon"), names: t("Floating notifications, Lock screen notifications, app icon badges"), open: openNotificationSettings },
    { what: t("Messages while Elelany is closed"), names: t("Autostart"), open: openAppSettings },
    { what: t("Calls on the locked phone"), names: t("Other permissions, then Show on Lock screen"), open: openAppSettings },
  ];

  return (
    <div data-xiaomi-switches className="mt-2 border-t border-slate-200 pt-2">
      <div className="text-[12px] leading-snug text-slate-500">{t("Xiaomi keeps these off for new apps. Only you can switch them on:")}</div>
      {switches.map(({ what, names, open }) => (
        <div key={what} className="mt-2 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[13px] font-semibold text-slate-700">{what}</div>
            <div className="text-[12px] leading-snug text-slate-500">{names}</div>
          </div>
          <button
            type="button"
            className="shrink-0 rounded-lg bg-white px-3 py-1.5 text-[12px] font-semibold text-slate-600 ring-1 ring-slate-200 transition hover:bg-slate-100"
            onClick={open}
          >
            {t("Open")}
          </button>
        </div>
      ))}
    </div>
  );
}

/** Stands above the phone's menu bar until somebody has looked at the switches. */
export function XiaomiHint({ onShow }: { onShow: () => void }) {
  const [hidden, setHidden] = useState(() => Date.now() < Number(window.localStorage.getItem(HIDDEN_UNTIL_KEY)));
  if (hidden) return null;

  const hideFor = (days: number) => {
    window.localStorage.setItem(HIDDEN_UNTIL_KEY, String(Date.now() + days * DAY_MS));
    setHidden(true);
  };

  return (
    <div className="absolute inset-x-3 bottom-[var(--below-tab-bar)] z-30 rounded-2xl border border-orange-100 bg-white/95 p-4 shadow-2xl backdrop-blur md:hidden group-has-[input:focus]/list:hidden">
      <div className="text-[15px] font-semibold text-slate-900">{t("Banners for new messages")}</div>
      <div className="mt-0.5 text-[13px] leading-snug text-slate-500">
        {t("Xiaomi keeps them off for new apps, and the number on the icon too. Only you can switch them on.")}
      </div>
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          className="flex-1 rounded-xl bg-orange-300 px-3 py-2 text-[14px] font-semibold text-white"
          onClick={() => {
            hideFor(36_500);
            onShow();
          }}
        >
          {t("Show me")}
        </button>
        <button type="button" className="rounded-xl px-3 py-2 text-[14px] font-semibold text-slate-500" onClick={() => hideFor(3)}>
          {t("Later")}
        </button>
      </div>
    </div>
  );
}
