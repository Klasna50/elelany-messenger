import { useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useDark } from "./appearance";
import {
  BACKGROUND_COLORS,
  DRAWINGS,
  MAX_FADE,
  backgroundCss,
  chooseOwnPhoto,
  groundColor,
  removeOwnPhoto,
  setChatBackground,
  useChatBackground,
  type BackgroundId,
  type ChatBackground,
} from "./chatBackground";
import { t, type TextKey } from "./language";
import { SettingsButton, SettingsSection } from "./SettingsWindow";

const BACKGROUND_NAMES: Array<{ id: BackgroundId; label: TextKey }> = [{ id: "none", label: "None" }, { id: "photo", label: "Your photo" }, ...DRAWINGS];

/** As in backgroundCss, for a box whose size is not known: photos and scenes fill it. */
function inSmall(background: ChatBackground, dark: boolean, scale: number): CSSProperties {
  if (background.id === "photo" && background.photo) return { background: `url("${background.photo.url}") center / cover` };
  return { background: (background.id !== "photo" && backgroundCss(background, dark, 180, 96, scale)) || "rgb(var(--surface))" };
}

/** Shows at once what the choices on the page do. */
export function LookPreview({ children }: { children: ReactNode }) {
  const background = useChatBackground();
  const dark = useDark();
  const fade = `rgb(var(--surface) / ${background.fade / 100})`;
  const photo = background.id === "photo" && background.photo;
  const css = photo ? `linear-gradient(${fade}, ${fade}), url("${photo.url}") center / cover` : backgroundCss(background, dark, 560, 180, 0.8);
  return (
    <div aria-hidden="true" className="mb-6 flex flex-col gap-2 rounded-2xl border border-slate-200 p-4 text-[15px]" style={css ? { background: css } : undefined}>
      {children}
    </div>
  );
}

export function ChatBackgroundSetting() {
  const background = useChatBackground();
  const dark = useDark();
  const input = useRef<HTMLInputElement>(null);
  const [failed, setFailed] = useState(false);
  const { id: chosen, color, fade, photo } = background;
  const pick = () => input.current?.click();

  return (
    <SettingsSection title={t("Chat background")} value={t(BACKGROUND_NAMES.find(({ id }) => id === chosen)!.label)} note={photo ? t("The photo stays on this device. Only you see it.") : undefined}>
      <div className="grid grid-cols-3 gap-x-3 gap-y-4 p-4 sm:grid-cols-4">
        {BACKGROUND_NAMES.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            aria-pressed={chosen === id}
            className="group min-w-0 text-center"
            onClick={() => {
              setFailed(false);
              if (id === "photo" && !photo) pick();
              else setChatBackground({ id });
            }}
          >
            <span
              className={`flex h-[84px] items-center justify-center overflow-hidden rounded-xl text-slate-500 ring-1 ring-slate-300 transition ${chosen === id ? "outline outline-[3px] outline-offset-2 outline-[var(--accent-500)]" : "group-hover:ring-slate-400"}`}
              style={inSmall({ ...background, id }, dark, 0.5)}
            >
              {id === "photo" && !photo ? (
                <svg viewBox="0 0 24 24" aria-hidden="true" className="h-8 w-8" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M13 4.500H6a2.500 2.500 0 0 0-2.500 2.500v10.500A2.500 2.500 0 0 0 6 20h11a2.500 2.500 0 0 0 2.500-2.500V11M4 17l4.500-4.500 3.500 3.500 2.500-2.500 4.500 4.500M8.500 8.800h.01M18.500 2.500v6M15.500 5.500h6" />
                </svg>
              ) : null}
            </span>
            <span className={`mt-2 block truncate text-[13px] ${chosen === id ? "font-bold text-slate-900" : "text-slate-600"}`}>{t(label)}</span>
          </button>
        ))}
      </div>

      {failed ? <p className="px-4 pb-4 text-[13px] text-rose-600">{t("This picture could not be opened.")}</p> : null}

      {chosen === "photo" ? (
        <div className="space-y-4 border-t border-slate-100 p-4">
          <label className="flex items-center gap-4 text-[14px] text-slate-700">
            <span className="shrink-0">{t("Soften the photo")}</span>
            <input type="range" className="settings-slider min-w-0 flex-1" min={0} max={MAX_FADE} step={5} value={fade} onChange={(event) => setChatBackground({ fade: Number(event.target.value) })} />
          </label>
          <div className="flex flex-wrap gap-2">
            <SettingsButton onClick={pick}>{t("Change photo")}</SettingsButton>
            <SettingsButton onClick={removeOwnPhoto}>{t("Remove photo")}</SettingsButton>
          </div>
        </div>
      ) : chosen !== "none" ? (
        <div className="border-t border-slate-100 p-4">
          <div className="mb-2 text-[14px] text-slate-700">{t("Background color")}</div>
          <div role="group" aria-label={t("Background color")} className="flex justify-between sm:justify-start sm:gap-1">
            {BACKGROUND_COLORS.map(({ id, label }) => (
              <button key={id} type="button" className="flex h-10 w-10 items-center justify-center rounded-full" aria-pressed={color === id} aria-label={t(label)} title={t(label)} onClick={() => setChatBackground({ color: id })}>
                <span
                  className={`h-7 w-7 rounded-full ring-1 ring-inset ring-shade/15 transition ${color === id ? "outline outline-[3px] outline-offset-2 outline-[var(--accent-500)]" : "hover:scale-110"}`}
                  style={{ background: groundColor(id, dark) }}
                />
              </button>
            ))}
          </div>
        </div>
      ) : null}

      <input
        ref={input}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (!file) return;
          chooseOwnPhoto(file).then(() => setFailed(false), () => setFailed(true));
        }}
      />
    </SettingsSection>
  );
}
