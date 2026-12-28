import { setAppearance, useAppearance, type Appearance } from "./appearance";
import { t, type TextKey } from "./language";
import { SettingsSection } from "./SettingsWindow";

type Colors = { ground: string; bubble: string; mine?: string };

const LIGHT = { ground: "#f4f4f4", bubble: "#ffffff" };
const DARK = { ground: "#11171d", bubble: "#36424f" };

export const APPEARANCES: Array<{ id: Appearance; label: TextKey; colors: Colors }> = [
  { id: "automatic", label: "Automatic", colors: LIGHT },
  { id: "light", label: "Light", colors: LIGHT },
  { id: "dark", label: "Dark", colors: DARK },
  { id: "gray", label: "Gray", colors: { ground: "#cbced2", bubble: "#f5f6f7" } },
  { id: "sand", label: "Sand", colors: { ground: "#f0e7d7", bubble: "#fffaf0" } },
  { id: "monochrome", label: "Monochrome", colors: { ground: "#ffffff", bubble: "#dedede", mine: "#262626" } },
  { id: "graphite", label: "Graphite", colors: { ground: "#262628", bubble: "#5b5b5f" } },
  { id: "midnight", label: "Midnight", colors: { ground: "#0e172b", bubble: "#34466b" } },
  { id: "black", label: "Black", colors: { ground: "#000000", bubble: "#303337" } },
];

/** A chat in small, always in the colours it stands for. */
function SmallChat({ colors, className = "" }: { colors: Colors; className?: string }) {
  return (
    <span className={`absolute inset-0 flex flex-col justify-center gap-1.5 px-3 ${className}`} style={{ backgroundColor: colors.ground }}>
      <span className="h-3 w-3/5 rounded-full" style={{ backgroundColor: colors.bubble }} />
      <span className="h-3 w-1/2 self-end rounded-full" style={{ backgroundColor: colors.mine || "var(--accent-400)" }} />
      <span className="h-3 w-2/5 rounded-full" style={{ backgroundColor: colors.bubble }} />
    </span>
  );
}

export function AppearanceSetting() {
  const appearance = useAppearance();

  return (
    <SettingsSection note={t("Automatic follows the setting of your device.")}>
      <div className="grid grid-cols-3 gap-x-3 gap-y-4 p-4">
        {APPEARANCES.map(({ id, label, colors }) => (
          <button key={id} type="button" aria-pressed={appearance === id} className="group min-w-0 text-center" onClick={() => setAppearance(id)}>
            <span className={`relative block h-[76px] overflow-hidden rounded-xl ring-1 ring-slate-300 transition ${appearance === id ? "outline outline-[3px] outline-offset-2 outline-[var(--accent-500)]" : "group-hover:ring-slate-400"}`}>
              <SmallChat colors={colors} />
              {id === "automatic" ? <SmallChat colors={DARK} className="[clip-path:polygon(100%_0,100%_100%,0_100%)]" /> : null}
            </span>
            <span className={`mt-2.5 block truncate text-[14px] ${appearance === id ? "font-bold text-slate-900" : "text-slate-600"}`}>{t(label)}</span>
          </button>
        ))}
      </div>
    </SettingsSection>
  );
}
