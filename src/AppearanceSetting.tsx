import { setAppearance, useAppearance, type Appearance } from "./appearance";
import { t, type TextKey } from "./language";

const CHOICES: Array<{ id: Appearance; label: TextKey }> = [
  { id: "automatic", label: "Automatic" },
  { id: "light", label: "Light" },
  { id: "dark", label: "Dark" },
];

export function AppearanceSetting() {
  const appearance = useAppearance();

  return (
    <div className="mb-4 border-b border-slate-100 pb-4">
      <div className="mb-2 text-[13px] font-bold uppercase tracking-[0.16em] text-slate-400">{t("Appearance")}</div>
      <div className="grid grid-cols-3 gap-2">
        {CHOICES.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            aria-pressed={appearance === id}
            className={`truncate rounded-xl border px-2 py-2 text-center text-[14px] font-semibold text-slate-700 transition ${appearance === id ? "border-slate-300 bg-slate-50 shadow-sm" : "border-slate-100 hover:bg-slate-50"}`}
            onClick={() => setAppearance(id)}
          >
            {t(label)}
          </button>
        ))}
      </div>
      <div className="mt-2 text-[13px] text-slate-500">{t("Automatic follows the setting of your device.")}</div>
    </div>
  );
}
