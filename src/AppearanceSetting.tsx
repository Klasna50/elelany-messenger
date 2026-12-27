import { setAppearance, useAppearance, type Appearance } from "./appearance";
import { t, type TextKey } from "./language";
import { SettingsSection } from "./SettingsWindow";

export const APPEARANCES: Array<{ id: Appearance; label: TextKey }> = [
  { id: "automatic", label: "Automatic" },
  { id: "light", label: "Light" },
  { id: "dark", label: "Dark" },
];

/** A chat in small, always in the colours it stands for. */
function SmallChat({ dark, className = "" }: { dark: boolean; className?: string }) {
  return (
    <span className={`absolute inset-0 flex flex-col justify-center gap-1.5 px-3 ${dark ? "bg-[#11171d]" : "bg-[#f4f4f4]"} ${className}`}>
      <span className={`h-3 w-3/5 rounded-full ${dark ? "bg-[#36424f]" : "bg-[#ffffff]"}`} />
      <span className="h-3 w-1/2 self-end rounded-full bg-[var(--accent-400)]" />
      <span className={`h-3 w-2/5 rounded-full ${dark ? "bg-[#36424f]" : "bg-[#ffffff]"}`} />
    </span>
  );
}

export function AppearanceSetting() {
  const appearance = useAppearance();

  return (
    <SettingsSection note={t("Automatic follows the setting of your device.")}>
      <div className="grid grid-cols-3 gap-3 p-4">
        {APPEARANCES.map(({ id, label }) => (
          <button key={id} type="button" aria-pressed={appearance === id} className="group min-w-0 text-center" onClick={() => setAppearance(id)}>
            <span className={`relative block h-[76px] overflow-hidden rounded-xl ring-1 ring-slate-300 transition ${appearance === id ? "outline outline-[3px] outline-offset-2 outline-[var(--accent-500)]" : "group-hover:ring-slate-400"}`}>
              <SmallChat dark={id === "dark"} />
              {id === "automatic" ? <SmallChat dark className="[clip-path:polygon(100%_0,100%_100%,0_100%)]" /> : null}
            </span>
            <span className={`mt-2.5 block truncate text-[14px] ${appearance === id ? "font-bold text-slate-900" : "text-slate-600"}`}>{t(label)}</span>
          </button>
        ))}
      </div>
    </SettingsSection>
  );
}
