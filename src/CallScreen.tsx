import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from "react";
import { SystemBars, SystemBarsStyle } from "@capacitor/core";
import { CallPhoneIcon } from "./callIcons";
import { t, type TextKey } from "./language";
import type { CallSound, SoundPlace } from "./phoneCall";
import { isPhoneApp } from "./platform";
import { usePressOutside } from "./pressOutside";

// The call on a phone, laid out like WhatsApp's: the other person fills the screen, the own picture is a small
// tile, and the buttons lie in a bar at the bottom. Computers have src/CallWindow.tsx instead.

// Until a video has its first picture, Android's web view shows a large grey play sign. An empty picture in the usual size prevents that.
export const EMPTY_POSTER = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='300' height='150'/%3E";
const BUTTONS_STAY_MS = 5_000;

export type CallScreenStatus = "calling" | "ringing" | "connecting" | "in-call";

export const icon = (paths: ReactNode, className = "h-7 w-7") => (
  <svg viewBox="0 0 24 24" aria-hidden="true" className={className} fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round">
    {paths}
  </svg>
);
export const SLASH = <path d="m4 4 16 16" />;
export const MIC = <path d="M12 3.8a2.8 2.8 0 0 0-2.8 2.8v5a2.8 2.8 0 0 0 5.6 0v-5A2.8 2.8 0 0 0 12 3.8ZM5.6 10.8a6.4 6.4 0 0 0 12.8 0M12 17.2v3M8.8 20.2h6.4" />;
export const CAMERA = <path d="M6 6.5h6a3 3 0 0 1 3 3v5a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3v-5a3 3 0 0 1 3-3Zm9 4 4.5-2.7a1 1 0 0 1 1.5.86v6.68a1 1 0 0 1-1.5.86L15 13.5" />;
const FLIP = <path d="M4 11a8 8 0 0 1 14.2-4L20 9M20 4.5V9h-4.5M20 13a8 8 0 0 1-14.2 4L4 15M4 19.5V15h4.5" />;
const SOUND: Record<SoundPlace["kind"], ReactNode> = {
  speaker: <path d="M4 9.5v5h3.5L12 18V6L7.5 9.5H4ZM15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11" />,
  earpiece: <path d="M8.5 3h7A1.5 1.5 0 0 1 17 4.5v15a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 7 19.5v-15A1.5 1.5 0 0 1 8.5 3ZM10.5 5.8h3" />,
  bluetooth: <path d="m7 7.5 10 9-5 4.5V3l5 4.5-10 9" />,
  headphones: <path d="M4.5 15v-3a7.5 7.5 0 0 1 15 0v3M4.5 14h2A1.5 1.5 0 0 1 8 15.5v3A1.5 1.5 0 0 1 6.5 20H6a1.5 1.5 0 0 1-1.5-1.5V14ZM19.5 14h-2a1.5 1.5 0 0 0-1.5 1.5v3a1.5 1.5 0 0 0 1.5 1.5h.500a1.5 1.5 0 0 0 1.5-1.5V14Z" />,
};
const SOUND_NAME: Record<Exclude<SoundPlace["kind"], "bluetooth">, TextKey> = { speaker: "Speaker", earpiece: "Phone", headphones: "Headphones" };
const soundName = (kind: SoundPlace["kind"]) => (kind === "bluetooth" ? "Bluetooth" : t(SOUND_NAME[kind]));

/** How long the talk has been going on, as 0:07 or 1:02:03. */
export function useTalkTime(since: number) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!since) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [since]);
  const seconds = Math.max(0, Math.floor((now - since) / 1000));
  const two = (value: number) => String(value).padStart(2, "0");
  const minutes = Math.floor(seconds / 60);
  return minutes < 60 ? `${minutes}:${two(seconds % 60)}` : `${Math.floor(minutes / 60)}:${two(minutes % 60)}:${two(seconds % 60)}`;
}

/** The sound comes from the <audio> in src/App.tsx, never from here. */
function Picture({ track, mirrored, whole }: { track: MediaStreamTrack; mirrored?: boolean; whole?: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [wide, setWide] = useState(false);
  const stream = useMemo(() => new MediaStream([track]), [track]);
  useEffect(() => {
    if (ref.current) ref.current.srcObject = stream;
  }, [stream]);
  const measure = () => setWide((ref.current?.videoWidth || 0) > (ref.current?.videoHeight || 0));
  return (
    <video
      ref={ref}
      autoPlay
      muted
      playsInline
      poster={EMPTY_POSTER}
      onLoadedMetadata={measure}
      onResize={measure}
      // From a computer the picture is wide. Filling an upright screen would leave little of it.
      className={`pointer-events-none h-full w-full ${whole && wide ? "object-contain" : "object-cover"} ${mirrored ? "-scale-x-100" : ""}`}
    />
  );
}

export function Face({ picture, name, className }: { picture: string | null; name: string; className: string }) {
  return (
    <div className={`flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-white/15 font-semibold text-white ${className}`}>
      {picture ? <img src={picture} alt="" className="h-full w-full object-cover" /> : (name.trim()[0] || "?").toUpperCase()}
    </div>
  );
}

type Corner = { right: boolean; low: boolean };

/** Lies in a corner of the screen. A finger can take it to another one. */
function Movable({ start, high, low, onTap, label, className, children }: { start: Corner; high: string; low: string; onTap: () => void; label: string; className: string; children: ReactNode }) {
  const ref = useRef<HTMLButtonElement>(null);
  const [corner, setCorner] = useState(start);
  const held = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const cameFrom = useRef<DOMRect | null>(null);

  // Glides from where the finger let go.
  useLayoutEffect(() => {
    const before = cameFrom.current;
    const button = ref.current;
    cameFrom.current = null;
    if (!before || !button) return;
    button.style.transform = "";
    const now = button.getBoundingClientRect();
    button.animate?.([{ transform: `translate(${before.left - now.left}px, ${before.top - now.top}px)` }, { transform: "none" }], { duration: 220, easing: "ease-out" });
  }, [corner]);

  const move = (event: PointerEvent) => {
    const from = held.current;
    if (!from || !ref.current) return;
    const [x, y] = [event.clientX - from.x, event.clientY - from.y];
    if (Math.hypot(x, y) > 8) from.moved = true;
    if (from.moved) ref.current.style.transform = `translate(${x}px, ${y}px)`;
  };
  const letGo = () => {
    if (!held.current?.moved || !ref.current) return;
    const place = ref.current.getBoundingClientRect();
    cameFrom.current = place;
    setCorner({ right: place.left + place.width / 2 > window.innerWidth / 2, low: place.top + place.height / 2 > window.innerHeight / 2 });
  };
  const style: CSSProperties = { [corner.right ? "right" : "left"]: 12, [corner.low ? "bottom" : "top"]: corner.low ? low : high };

  return (
    <button
      ref={ref}
      type="button"
      aria-label={label}
      style={style}
      className={`absolute touch-none select-none transition-[top,bottom] duration-200 ${className}`}
      onPointerDown={(event) => {
        held.current = { x: event.clientX, y: event.clientY, moved: false };
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={move}
      onPointerUp={letGo}
      onPointerCancel={letGo}
      onClick={() => {
        if (!held.current?.moved) onTap();
        held.current = null;
      }}
    >
      {children}
    </button>
  );
}

function RoundButton({ label, lit, className = "", onClick, children }: { label: string; lit?: boolean; className?: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={lit}
      onClick={onClick}
      className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-full transition active:scale-95 ${className || (lit ? "bg-white text-slate-900" : "bg-white/15 text-white")}`}
    >
      {children}
    </button>
  );
}

export function CallScreen({
  status,
  video,
  name,
  picture,
  problem,
  reconnecting,
  since,
  myTrack,
  mirrored,
  theirTrack,
  muted,
  sound,
  small,
  miniature,
  onSmall,
  onAccept,
  onEnd,
  onMute,
  onCamera,
  onFlip,
  onSound,
}: {
  status: CallScreenStatus;
  video: boolean;
  name: string;
  picture: string | null;
  problem: string;
  reconnecting: boolean;
  since: number;
  /** The own camera, null while it is off. */
  myTrack: MediaStreamTrack | null;
  mirrored: boolean;
  theirTrack: MediaStreamTrack | null;
  muted: boolean;
  sound: CallSound;
  /** The chats are in front, and the call is a small tile above them. */
  small: boolean;
  /** Android shows the whole app as a small window above other apps. */
  miniature: boolean;
  onSmall: (small: boolean) => void;
  onAccept: () => void;
  onEnd: () => void;
  onMute: () => void;
  onCamera: () => void;
  onFlip: () => void;
  onSound: (id: string) => void;
}) {
  const time = useTalkTime(since);
  const [swapped, setSwapped] = useState(false);
  const [buttonsHidden, setButtonsHidden] = useState(false);
  const [choosingSound, setChoosingSound] = useState(false);
  const [touches, setTouches] = useState(0);

  // Android's back button. While it rings there is nothing to go back to.
  usePressOutside(!small, () => true, () => (choosingSound ? setChoosingSound(false) : status !== "ringing" && onSmall(true)));

  // The phone's own clock and signs above the dark screen.
  useEffect(() => {
    if (!isPhoneApp || small) return;
    void SystemBars.setStyle({ style: SystemBarsStyle.Dark });
    return () => void SystemBars.setStyle({ style: SystemBarsStyle.Light });
  }, [small]);

  const talking = status === "in-call";
  // Before somebody answers, the own picture fills the screen.
  const mineIsLarge = Boolean(myTrack) && (theirTrack ? swapped : !talking);
  const large = mineIsLarge ? myTrack : theirTrack;
  const tile = mineIsLarge ? theirTrack : myTrack;
  const canHide = talking && Boolean(large) && !choosingSound && !problem && !reconnecting;

  useEffect(() => {
    setButtonsHidden(false);
    if (!canHide) return;
    const timer = window.setTimeout(() => setButtonsHidden(true), BUTTONS_STAY_MS);
    return () => window.clearTimeout(timer);
  }, [canHide, touches]);

  const line =
    problem || (reconnecting ? t("Reconnecting…") : talking ? time : status === "calling" ? t("Calling…") : status === "connecting" ? t("Connecting…") : video ? t("Elelany video call") : t("Elelany voice call"));
  const current = sound.places.find((place) => place.id === sound.current);
  const onlyTwo = sound.places.length === 2 && current;
  const pressSound = () => (onlyTwo ? onSound(sound.places.find((place) => place !== current)!.id) : setChoosingSound(true));

  if (miniature || small) {
    const shown = theirTrack || (talking ? null : myTrack);
    const inside = shown ? (
      <Picture key={shown.id} track={shown} mirrored={shown === myTrack && mirrored} />
    ) : (
      <span className="flex h-full w-full flex-col items-center justify-center gap-2 px-2">
        <Face picture={picture} name={name} className="h-14 w-14 text-[22px]" />
        <span className="max-w-full truncate text-[12px] font-semibold tabular-nums">{line}</span>
      </span>
    );
    if (miniature) return <div className="fixed inset-0 z-[90] bg-[#0f191e] text-white" data-call-screen="miniature">{inside}</div>;
    return (
      <div className="pointer-events-none fixed inset-0 z-50" data-call-screen="small">
        <Movable
          key="small"
          start={{ right: true, low: false }}
          high="calc(env(safe-area-inset-top, 0px) + 72px)"
          low="calc(env(safe-area-inset-bottom, 0px) + 96px)"
          onTap={() => onSmall(false)}
          label={t("Back to the call")}
          className={`pointer-events-auto overflow-hidden rounded-2xl bg-[#0f191e] text-white shadow-2xl ring-1 ring-black/10 ${shown ? "h-[168px] w-[104px]" : "h-[104px] w-[96px]"}`}
        >
          {inside}
        </Movable>
      </div>
    );
  }

  const hides = `transition duration-200 ${buttonsHidden ? "pointer-events-none opacity-0" : ""}`;
  return (
    <div
      className="fixed inset-0 z-50 touch-manipulation select-none overflow-hidden bg-[#0f191e] text-white"
      data-call-screen="large"
      onClick={(event) => {
        if (buttonsHidden || (event.target as Element).closest("button")) setTouches((count) => count + 1);
        else if (choosingSound) setChoosingSound(false);
        else if (canHide) setButtonsHidden(true);
      }}
    >
      {large ? (
        <div className="absolute inset-0">
          <Picture key={large.id} track={large} mirrored={large === myTrack && mirrored} whole />
        </div>
      ) : (
        <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-b from-[#1b2c33] to-[#0f191e]">
          <Face picture={picture} name={name} className="h-40 w-40 text-[60px]" />
        </div>
      )}

      <div className={`absolute inset-x-0 top-0 flex items-start gap-2 bg-gradient-to-b from-black/55 to-transparent px-3 pb-10 pt-[calc(env(safe-area-inset-top,0px)+10px)] ${hides}`}>
        {status === "ringing" ? (
          <span className="w-11" />
        ) : (
          <button type="button" aria-label={t("Make the call small")} onClick={() => onSmall(true)} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/15">
            {icon(<path d="m6 9.5 6 6 6-6" />, "h-6 w-6")}
          </button>
        )}
        <div className="min-w-0 flex-1 text-center" role="status">
          <div className="truncate text-[20px] font-bold leading-6">{name}</div>
          <div className="mt-0.5 text-[15px] tabular-nums text-white/80">{line}</div>
        </div>
        {myTrack && status !== "ringing" ? (
          <button type="button" aria-label={t("Switch camera")} onClick={onFlip} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/15">
            {icon(FLIP, "h-6 w-6")}
          </button>
        ) : (
          <span className="w-11" />
        )}
      </div>

      {tile ? (
        <Movable
          key="tile"
          start={{ right: true, low: true }}
          high={`calc(env(safe-area-inset-top, 0px) + ${buttonsHidden ? 12 : 78}px)`}
          low={`calc(env(safe-area-inset-bottom, 0px) + ${buttonsHidden ? 16 : 116}px)`}
          onTap={() => setSwapped((value) => !value)}
          label={t("Swap the pictures")}
          className="h-[160px] w-[100px] overflow-hidden rounded-2xl bg-[#1b2c33] shadow-xl"
        >
          <Picture key={tile.id} track={tile} mirrored={tile === myTrack && mirrored} />
        </Movable>
      ) : null}

      {status === "ringing" ? (
        <div className="absolute inset-x-0 bottom-0 flex justify-around bg-gradient-to-t from-black/55 to-transparent px-8 pb-[calc(env(safe-area-inset-bottom,0px)+40px)] pt-10">
          {[
            { label: t("Decline"), color: "bg-[#f0284a]", press: onEnd, inside: <CallPhoneIcon className="h-8 w-8 rotate-[135deg]" /> },
            { label: t("Accept"), color: "bg-[#1fa855]", press: onAccept, inside: video ? icon(CAMERA, "h-8 w-8") : <CallPhoneIcon className="h-8 w-8" /> },
          ].map(({ label, color, press, inside }) => (
            <div key={label} className="flex flex-col items-center gap-2 text-[15px]">
              <button type="button" aria-label={label} onClick={press} className={`flex h-[72px] w-[72px] items-center justify-center rounded-full transition active:scale-95 ${color}`}>
                {inside}
              </button>
              {label}
            </div>
          ))}
        </div>
      ) : (
        <div className={`absolute inset-x-0 bottom-0 flex flex-col items-center gap-3 px-3 pb-[calc(env(safe-area-inset-bottom,0px)+16px)] ${hides}`}>
          {choosingSound ? (
            <div className="w-full max-w-[360px] overflow-hidden rounded-3xl bg-[#23343c] shadow-xl" role="menu">
              {sound.places.map((place) => (
                <button
                  key={place.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={place.id === sound.current}
                  onClick={() => {
                    onSound(place.id);
                    setChoosingSound(false);
                  }}
                  className="flex w-full items-center gap-4 px-5 py-3.5 text-left text-[16px]"
                >
                  {icon(SOUND[place.kind], "h-6 w-6 shrink-0")}
                  <span className="min-w-0 flex-1 truncate">{place.name || soundName(place.kind)}</span>
                  {place.id === sound.current ? icon(<path d="m5 12.5 4.5 4.5L19 7.5" />, "h-5 w-5 shrink-0") : null}
                </button>
              ))}
            </div>
          ) : null}
          <div className="flex w-full max-w-[360px] items-center justify-evenly rounded-[36px] bg-[#1b2a31]/90 px-2 py-2.5 shadow-xl">
            <RoundButton label={myTrack ? t("Camera off") : t("Camera on")} lit={Boolean(myTrack)} onClick={onCamera}>
              {icon(<>{CAMERA}{myTrack ? null : SLASH}</>)}
            </RoundButton>
            {sound.places.length > 1 ? (
              <RoundButton label={onlyTwo ? t("Speaker") : t("Sound")} lit={current?.kind === "speaker"} onClick={pressSound}>
                {icon(SOUND[onlyTwo ? "speaker" : current?.kind || "speaker"])}
              </RoundButton>
            ) : null}
            <RoundButton label={muted ? t("Unmute") : t("Mute")} lit={muted} onClick={onMute}>
              {icon(<>{MIC}{muted ? SLASH : null}</>)}
            </RoundButton>
            <RoundButton label={t("End call")} className="bg-[#f0284a] text-white" onClick={onEnd}>
              <CallPhoneIcon className="h-7 w-7 rotate-[135deg]" />
            </RoundButton>
          </div>
        </div>
      )}
    </div>
  );
}
