import { useState } from "react";
import { useDark } from "./appearance";
import { bubbleGround, isUntouched, resetBubbleColor, setBubbleColor, useBubbleColors, USUAL_SATURATION, type BubbleSide } from "./bubbleColors";
import { t, type TextKey } from "./language";
import { SettingsButton, SettingsChoice, SettingsSection } from "./SettingsWindow";

const COLORS: Array<{ color: string; label: TextKey }> = [
  { color: "#22c55e", label: "Green" },
  { color: "#14b8a6", label: "Teal" },
  { color: "#0ea5e9", label: "Sky" },
  { color: "#3b82f6", label: "Blue" },
  { color: "#8b5cf6", label: "Violet" },
  { color: "#d946ef", label: "Fuchsia" },
  { color: "#ec4899", label: "Pink" },
  { color: "#ef4444", label: "Red" },
  { color: "#f97316", label: "Orange" },
  { color: "#eab308", label: "Yellow" },
  { color: "#84cc16", label: "Lime" },
  { color: "#808080", label: "Gray" },
];

const RING = "outline outline-[3px] outline-offset-2 outline-[var(--accent-500)]";

export function BubbleColorSetting({ themeColor }: { themeColor: string }) {
  const colors = useBubbleColors();
  const dark = useDark();
  const [side, setSide] = useState<BubbleSide>("mine");
  const { color, saturation } = colors[side];
  const untouched = isUntouched(colors[side]);
  const shown = saturation ?? USUAL_SATURATION;
  const isOwn = Boolean(color) && !COLORS.some((entry) => entry.color === color);

  return (
    <SettingsSection title={t("Message bubbles")}>
      <SettingsChoice
        label={t("Message bubbles")}
        options={[
          { id: "mine", label: t("My messages") },
          { id: "theirs", label: t("Received messages") },
        ]}
        chosen={side}
        onChoose={setSide}
      />
      <div role="group" aria-label={t("Bubble color")} className="grid grid-cols-[repeat(auto-fill,minmax(44px,1fr))] justify-items-center gap-y-1 px-3 pb-2">
        <button type="button" className="flex h-11 w-11 items-center justify-center rounded-full" aria-pressed={!color} aria-label={t("As in the theme")} title={t("As in the theme")} onClick={() => setBubbleColor(side, { color: "" })}>
          <span
            className={`flex h-8 w-8 items-center justify-center rounded-full text-[15px] text-slate-600 ring-1 ring-inset ring-shade/15 ${color ? "hover:scale-110" : RING} transition`}
            style={{ background: untouched && side === "theirs" ? "rgb(var(--bubble))" : bubbleGround(themeColor, shown, dark) }}
          >
            A
          </span>
        </button>
        {COLORS.map((entry) => (
          <button key={entry.color} type="button" className="flex h-11 w-11 items-center justify-center rounded-full" aria-pressed={color === entry.color} aria-label={t(entry.label)} title={t(entry.label)} onClick={() => setBubbleColor(side, { color: entry.color })}>
            <span className={`h-8 w-8 rounded-full ring-1 ring-inset ring-shade/15 transition ${color === entry.color ? RING : "hover:scale-110"}`} style={{ background: bubbleGround(entry.color, shown, dark) }} />
          </button>
        ))}
        <label className="relative flex h-11 w-11 cursor-pointer items-center justify-center rounded-full" title={t("Your own color")}>
          <span
            className={`h-8 w-8 rounded-full ring-1 ring-inset ring-shade/15 transition ${isOwn ? RING : "hover:scale-110"}`}
            style={{ background: isOwn ? bubbleGround(color, shown, dark) : "conic-gradient(#f87171, #facc15, #4ade80, #22d3ee, #818cf8, #e879f9, #f87171)" }}
          />
          <input type="color" aria-label={t("Your own color")} className="absolute inset-0 h-full w-full cursor-pointer opacity-0" value={color || "#3b82f6"} onChange={(event) => setBubbleColor(side, { color: event.target.value })} />
        </label>
      </div>
      <div className="flex items-center gap-4 border-t border-slate-100 p-4">
        <span className="shrink-0 text-[14px] text-slate-700">{t("Saturation")}</span>
        <input type="range" className="settings-slider min-w-0 flex-1" aria-label={t("Bubble saturation")} min={0} max={100} step={5} value={shown} onChange={(event) => setBubbleColor(side, { saturation: Number(event.target.value) })} />
        {/* Keeps its place, or the slider would change its length under the finger. */}
        <span className={untouched ? "invisible" : ""}>
          <SettingsButton onClick={() => resetBubbleColor(side)}>{t("Reset")}</SettingsButton>
        </span>
      </div>
    </SettingsSection>
  );
}
