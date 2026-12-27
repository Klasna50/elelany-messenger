import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode, type Ref } from "react";
import { CallPhoneIcon } from "./callIcons";
import { canChooseSpeaker, canShareScreen, desktopApp, deviceInUse, useCallDevices, type CallDeviceKind, type ShareSource } from "./callDevices";
import { CAMERA, EMPTY_POSTER, Face, icon, MIC, SLASH, useTalkTime, type CallScreenStatus } from "./CallScreen";
import { t, type TextKey } from "./language";
import { onTouchScreen } from "./platform";

// The call on a computer: it fills the window or the whole screen, or becomes a small window above the chats.
// Phones have src/CallScreen.tsx.

const BUTTONS_STAY_MS = 3_000;
/** The Mac app moves its window with the upper 30 pixels, where no button can be pressed. */
const TOP = desktopApp?.platform === "darwin" ? 38 : 16;

const CHECK = <path d="m5 12.5 4.5 4.5L19 7.5" />;
const SHARE = <path d="M5 4.5h14A1.5 1.5 0 0 1 20.5 6v9.5A1.5 1.5 0 0 1 19 17H5a1.5 1.5 0 0 1-1.5-1.5V6A1.5 1.5 0 0 1 5 4.5ZM8.5 20h7M12 13.8V8M9.5 10.3 12 7.8l2.5 2.5" />;
const FULL = <path d="M4.5 9V4.5H9M15 4.5h4.5V9M19.5 15v4.5H15M9 19.5H4.5V15" />;
const NOT_FULL = <path d="M9 4.5V9H4.5M19.5 9H15V4.5M15 19.5V15h4.5M4.5 15H9v4.5" />;
const SMALL = <path d="M5 4.5h14A1.5 1.5 0 0 1 20.5 6v12a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 18V6A1.5 1.5 0 0 1 5 4.5ZM12.5 12.5h5v4h-5ZM6.5 7.5l3.5 3.5M10 8v3H7" />;
const ABOVE = <path d="M10 5H5.5A1.5 1.5 0 0 0 4 6.5v12A1.5 1.5 0 0 0 5.5 20h12a1.5 1.5 0 0 0 1.5-1.5V14M14 4h6v6M20 4l-8.5 8.5" />;
const SWAP = <path d="M4 9h14M14.5 5.5 18 9l-3.5 3.5M20 15.5H6M9.5 12 6 15.5 9.5 19" />;
const UP = <path d="m7 14 5-5 5 5" />;

type Size = { width: number; height: number };

/** The sound comes from the <audio> in src/App.tsx, never from here. */
function Video({ track, className, onSize, videoRef }: { track: MediaStreamTrack; className: string; onSize?: (size: Size) => void; videoRef?: Ref<HTMLVideoElement> }) {
  const stream = useMemo(() => new MediaStream([track]), [track]);
  const own = useRef<HTMLVideoElement | null>(null);
  useEffect(() => {
    if (own.current) own.current.srcObject = stream;
  }, [stream]);
  const measure = () => own.current?.videoWidth && onSize?.({ width: own.current.videoWidth, height: own.current.videoHeight });
  return (
    <video
      ref={(video) => {
        own.current = video;
        if (typeof videoRef === "function") videoRef(video);
        else if (videoRef) (videoRef as { current: HTMLVideoElement | null }).current = video;
      }}
      autoPlay
      muted
      playsInline
      poster={EMPTY_POSTER}
      onLoadedMetadata={measure}
      onResize={measure}
      className={`pointer-events-none ${className}`}
    />
  );
}

/** Fills the window where that cuts little away. An upright picture or a shared screen is shown whole. */
function LargePicture({ track, mirrored, whole }: { track: MediaStreamTrack; mirrored: boolean; whole: boolean }) {
  const [size, setSize] = useState<Size | null>(null);
  const [room, setRoom] = useState(window.innerWidth / window.innerHeight);
  useEffect(() => {
    const measure = () => setRoom(window.innerWidth / window.innerHeight);
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);
  const shape = size ? size.width / size.height : room;
  const fill = !whole && Math.min(shape / room, room / shape) > 0.65;
  return <Video track={track} onSize={setSize} className={`h-full w-full ${fill ? "object-cover" : "object-contain"} ${mirrored ? "-scale-x-100" : ""}`} />;
}

type Corner = { right: boolean; low: boolean };

/** Lies in a corner. The mouse can take it to another one. */
function Floating({ start, high, low, className, style, onPress, children }: { start: Corner; high: number; low: number; className: string; style?: CSSProperties; onPress: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [corner, setCorner] = useState(start);
  const held = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const cameFrom = useRef<DOMRect | null>(null);

  // Glides from where it was let go.
  useLayoutEffect(() => {
    const before = cameFrom.current;
    const box = ref.current;
    cameFrom.current = null;
    if (!before || !box) return;
    box.style.transform = "";
    const now = box.getBoundingClientRect();
    box.animate([{ transform: `translate(${before.left - now.left}px, ${before.top - now.top}px)` }, { transform: "none" }], { duration: 220, easing: "ease-out" });
  }, [corner]);

  const move = (event: PointerEvent) => {
    const from = held.current;
    if (!from || !ref.current) return;
    const [x, y] = [event.clientX - from.x, event.clientY - from.y];
    if (Math.hypot(x, y) > 5) from.moved = true;
    if (from.moved) ref.current.style.transform = `translate(${x}px, ${y}px)`;
  };
  const letGo = (pressed: boolean) => {
    const from = held.current;
    held.current = null;
    if (!from || !ref.current) return;
    if (!from.moved) return void (pressed && onPress());
    const place = ref.current.getBoundingClientRect();
    cameFrom.current = place;
    setCorner({ right: place.left + place.width / 2 > window.innerWidth / 2, low: place.top + place.height / 2 > window.innerHeight / 2 });
  };

  return (
    <div
      ref={ref}
      style={{ ...style, [corner.right ? "right" : "left"]: 16, [corner.low ? "bottom" : "top"]: corner.low ? low : high }}
      className={`absolute cursor-pointer touch-none select-none overflow-hidden transition-[top,bottom] duration-200 ${className}`}
      onPointerDown={(event) => {
        if (event.button || (event.target as Element).closest("button")) return;
        held.current = { x: event.clientX, y: event.clientY, moved: false };
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={move}
      onPointerUp={() => letGo(true)}
      onPointerCancel={() => letGo(false)}
      onDoubleClick={(event) => event.stopPropagation()}
    >
      {children}
    </div>
  );
}

function Button({ label, hint, look = "bg-white/15 text-white hover:bg-white/25", size = "h-[52px] w-[52px]", onClick, children, ...state }: { label: string; hint?: string; look?: string; size?: string; onClick: () => void; children: ReactNode; "aria-pressed"?: boolean; "aria-expanded"?: boolean }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={hint ? `${label} (${hint})` : label}
      onClick={onClick}
      className={`flex shrink-0 items-center justify-center rounded-full outline-none transition focus-visible:ring-2 focus-visible:ring-white active:scale-95 ${size} ${look}`}
      {...state}
    >
      {children}
    </button>
  );
}

const RED = "bg-[#f0284a] text-white hover:bg-[#d81f3f]";
const OFF = "bg-white text-slate-900 hover:bg-white/85";
const hangUpIcon = (className: string) => <CallPhoneIcon className={`${className} rotate-[135deg]`} />;
const DEVICE_NAME: Record<CallDeviceKind, TextKey> = { audioinput: "Microphone", audiooutput: "Speaker", videoinput: "Camera" };

function DeviceMenu({ kinds, tracks, onDevice }: { kinds: CallDeviceKind[]; tracks: Partial<Record<CallDeviceKind, MediaStreamTrack | null>>; onDevice: (kind: CallDeviceKind, id: string) => void }) {
  const devices = useCallDevices(true);
  return (
    <div role="menu" className="absolute bottom-[calc(100%+14px)] left-1/2 max-h-[50vh] w-[320px] -translate-x-1/2 overflow-y-auto rounded-2xl bg-[#23343c] py-2 text-left shadow-2xl ring-1 ring-white/10">
      {kinds.map((kind) => {
        const current = deviceInUse(kind, devices, tracks[kind] || null);
        return (
          <div key={kind} role="group" aria-label={t(DEVICE_NAME[kind])}>
            <div className="px-4 pb-1 pt-2 text-[12px] font-bold text-white/55">{t(DEVICE_NAME[kind])}</div>
            {devices
              .filter((device) => device.kind === kind)
              .map((device) => (
                <button
                  key={device.deviceId}
                  type="button"
                  role="menuitemradio"
                  aria-checked={device.deviceId === current}
                  onClick={() => onDevice(kind, device.deviceId)}
                  className="flex w-full items-center gap-3 px-4 py-2 text-left text-[14px] outline-none hover:bg-white/10 focus-visible:bg-white/10"
                >
                  <span className="flex h-4 w-4 shrink-0 items-center">{device.deviceId === current ? icon(CHECK, "h-4 w-4") : null}</span>
                  <span className="min-w-0 truncate">{device.label}</span>
                </button>
              ))}
          </div>
        );
      })}
    </div>
  );
}

/** The desktop app has no choice of its own, unlike a browser. */
function ShareChooser({ onChoose, onClose }: { onChoose: (id: string) => void; onClose: () => void }) {
  const [sources, setSources] = useState<ShareSource[] | null | undefined>();
  useEffect(() => {
    let current = true;
    desktopApp
      ?.listScreens?.()
      .catch(() => null)
      .then((found) => current && setSources(found));
    return () => {
      current = false;
    };
  }, []);
  const groups = [
    { title: t("Screens"), list: sources?.filter((source) => source.screen) || [] },
    { title: t("App windows"), list: sources?.filter((source) => !source.screen) || [] },
  ];
  return (
    <div className="absolute inset-0 flex items-center justify-center bg-black/60 p-8" onClick={(event) => event.target === event.currentTarget && onClose()}>
      <div role="dialog" aria-label={t("Choose what to share")} className="flex max-h-full w-full max-w-[720px] flex-col rounded-3xl bg-[#1b2a31] shadow-2xl ring-1 ring-white/10">
        <div className="flex items-center justify-between px-6 pb-2 pt-5">
          <div className="text-[18px] font-bold">{t("Choose what to share")}</div>
          <Button label={t("Close")} size="h-9 w-9" onClick={onClose}>
            {icon(<path d="m6.5 6.5 11 11M17.5 6.5l-11 11" />, "h-5 w-5")}
          </Button>
        </div>
        <div className="min-h-[160px] overflow-y-auto px-6 pb-6">
          {sources === null ? (
            <div className="space-y-4 pt-3 text-[15px] leading-6 text-white/80">
              <p>{t("Your computer does not let Elelany see the screen yet. Allow it in the system settings, then start Elelany again.")}</p>
              {desktopApp?.platform === "darwin" ? (
                <button type="button" onClick={() => desktopApp?.openScreenSettings?.()} className="rounded-full bg-white px-5 py-2.5 text-[14px] font-bold text-slate-900 hover:bg-white/85">
                  {t("Open system settings")}
                </button>
              ) : null}
            </div>
          ) : null}
          {groups.map(({ title, list }) =>
            list.length ? (
              <div key={title}>
                <div className="pb-2 pt-3 text-[13px] font-bold text-white/55">{title}</div>
                <div className="grid grid-cols-3 gap-3">
                  {list.map((source) => (
                    <button key={source.id} type="button" onClick={() => onChoose(source.id)} className="rounded-2xl p-2 text-left outline-none transition hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-white">
                      <img src={source.picture} alt="" className="aspect-[16/10] w-full rounded-lg bg-black/40 object-contain" />
                      <span className="mt-1.5 block truncate text-[13px]">{source.name}</span>
                    </button>
                  ))}
                </div>
              </div>
            ) : null
          )}
        </div>
      </div>
    </div>
  );
}

export function CallWindow({
  status,
  video,
  name,
  picture,
  problem,
  reconnecting,
  since,
  myTrack,
  myMicrophone,
  myScreen,
  theirTrack,
  theyShare,
  theyAreMuted,
  muted,
  small,
  onSmall,
  onAccept,
  onEnd,
  onMute,
  onCamera,
  onDevice,
  onShare,
  onStopSharing,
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
  myMicrophone: MediaStreamTrack | null;
  /** The own screen while it is shared. */
  myScreen: MediaStreamTrack | null;
  /** Their camera, or their screen while `theyShare`. */
  theirTrack: MediaStreamTrack | null;
  theyShare: boolean;
  theyAreMuted: boolean;
  muted: boolean;
  /** The chats are in front, and the call is a small window above them. */
  small: boolean;
  onSmall: (small: boolean) => void;
  onAccept: () => void;
  onEnd: () => void;
  onMute: () => void;
  onCamera: () => void;
  onDevice: (kind: CallDeviceKind, id: string) => void;
  onShare: (source?: string) => void;
  onStopSharing: () => void;
}) {
  const time = useTalkTime(since);
  const root = useRef<HTMLDivElement>(null);
  const aboveRef = useRef<HTMLVideoElement>(null);
  const hideTimer = useRef(0);
  const [swapped, setSwapped] = useState(false);
  const [buttonsHidden, setButtonsHidden] = useState(false);
  const [menu, setMenu] = useState<"sound" | "camera" | null>(null);
  const [choosingScreen, setChoosingScreen] = useState(false);
  const [full, setFull] = useState(false);
  const [above, setAbove] = useState(false);
  const [tileUpright, setTileUpright] = useState(false);

  const ringing = status === "ringing";
  const talking = status === "in-call";
  const large = !small && !ringing;
  const mine = myScreen || myTrack;
  // Before somebody answers, the own picture fills the window.
  const mineIsLarge = Boolean(mine) && (theirTrack ? swapped : !talking);
  const largeTrack = mineIsLarge ? mine : theirTrack;
  const tileTrack = mineIsLarge ? theirTrack : mine;
  const mirrored = (track: MediaStreamTrack) => track === myTrack;
  const canHide = large && talking && Boolean(largeTrack) && !menu && !choosingScreen && !problem && !reconnecting;

  const wake = () => {
    setButtonsHidden(false);
    window.clearTimeout(hideTimer.current);
    if (canHide) hideTimer.current = window.setTimeout(() => setButtonsHidden(true), BUTTONS_STAY_MS);
  };
  useEffect(() => {
    wake();
    return () => window.clearTimeout(hideTimer.current);
  }, [canHide]);

  useEffect(() => {
    const look = () => setFull(Boolean(root.current) && document.fullscreenElement === root.current);
    document.addEventListener("fullscreenchange", look);
    return () => document.removeEventListener("fullscreenchange", look);
  }, []);
  const toggleFull = () => {
    const change = document.fullscreenElement ? document.exitFullscreen() : root.current?.requestFullscreen();
    change?.catch((error) => console.warn("Full screen", error));
  };

  const makeSmall = () => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    setMenu(null);
    onSmall(true);
  };

  const showAbove = async () => {
    try {
      await aboveRef.current?.requestPictureInPicture();
      makeSmall();
    } catch (error) {
      console.warn("Above other apps", error);
    }
  };
  useEffect(() => {
    const video = aboveRef.current;
    if (!video) return setAbove(false);
    const look = () => setAbove(document.pictureInPictureElement === video);
    video.addEventListener("enterpictureinpicture", look);
    video.addEventListener("leavepictureinpicture", look);
    return () => {
      video.removeEventListener("enterpictureinpicture", look);
      video.removeEventListener("leavepictureinpicture", look);
      // It would stay after the call, with the last picture.
      if (document.pictureInPictureElement === video) void document.exitPictureInPicture().catch(() => undefined);
    };
  }, [theirTrack]);

  // What is typed would otherwise go into the message behind the call.
  useEffect(() => {
    if (large) root.current?.focus();
  }, [large]);

  const pressKey = (event: KeyboardEvent) => {
    if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
    const key = event.key.toLowerCase();
    if (key === "escape" && (menu || choosingScreen)) {
      setMenu(null);
      setChoosingScreen(false);
    } else if (key === "m") onMute();
    else if (key === "v") onCamera();
    else if (key === "f" && document.fullscreenEnabled) toggleFull();
    else return;
    event.preventDefault();
    wake();
  };
  const pressKeyRef = useRef(pressKey);
  pressKeyRef.current = pressKey;
  useEffect(() => {
    if (!large) return;
    const listen = (event: KeyboardEvent) => {
      if (!(event.target as Element | null)?.closest?.("input, textarea, [contenteditable=true]")) pressKeyRef.current(event);
    };
    window.addEventListener("keydown", listen);
    return () => window.removeEventListener("keydown", listen);
  }, [large]);

  const line =
    problem || (reconnecting ? t("Reconnecting…") : talking ? time : status === "calling" ? t("Calling…") : status === "connecting" ? t("Connecting…") : video ? t("Elelany video call") : t("Elelany voice call"));

  const muteButton = (size?: string, iconSize = "h-6 w-6") => (
    <Button label={muted ? t("Unmute") : t("Mute")} hint={small ? undefined : "M"} aria-pressed={muted} look={muted ? OFF : undefined} size={size} onClick={onMute}>
      {icon(<>{MIC}{muted ? SLASH : null}</>, iconSize)}
    </Button>
  );
  const cameraButton = (size?: string, iconSize = "h-6 w-6") => (
    <Button label={myTrack ? t("Camera off") : t("Camera on")} hint={small ? undefined : "V"} aria-pressed={!myTrack} look={myTrack ? undefined : OFF} size={size} onClick={onCamera}>
      {icon(<>{CAMERA}{myTrack ? null : SLASH}</>, iconSize)}
    </Button>
  );
  const withMenu = (which: "sound" | "camera", button: ReactNode, label: string, kinds: CallDeviceKind[]) => (
    <div className="relative flex items-center rounded-full bg-white/10" data-call-menu>
      {button}
      <Button label={label} aria-expanded={menu === which} look="text-white/80 hover:text-white" size="h-[52px] w-8" onClick={() => setMenu(menu === which ? null : which)}>
        {icon(UP, `h-4 w-4 transition ${menu === which ? "rotate-180" : ""}`)}
      </Button>
      {menu === which ? (
        <DeviceMenu
          kinds={kinds}
          tracks={{ audioinput: myMicrophone, videoinput: myTrack }}
          onDevice={(kind, id) => {
            onDevice(kind, id);
            setMenu(null);
          }}
        />
      ) : null}
    </div>
  );

  // Stays while the call changes between large and small, because the window above other apps ends with it.
  const forAbove = theirTrack && document.pictureInPictureEnabled ? <Video key="above" track={theirTrack} videoRef={aboveRef} className="absolute bottom-0 right-0 h-px w-px opacity-0" /> : null;

  let content: ReactNode;
  if (ringing) {
    content = (
      <div role="alertdialog" aria-label={t("Incoming call")} style={{ top: TOP + 8 }} className="pointer-events-auto absolute right-5 w-[360px] rounded-3xl bg-[#1b2a31] p-5 shadow-2xl ring-1 ring-white/10">
        <div className="flex items-center gap-4">
          <Face picture={picture} name={name} className="h-14 w-14 text-[22px]" />
          <div className="min-w-0">
            <div className="truncate text-[17px] font-bold">{name}</div>
            <div role="status" className="truncate text-[14px] text-white/70">
              {line}
            </div>
          </div>
        </div>
        <div className="mt-5 flex gap-3 text-[15px] font-bold">
          <button type="button" onClick={onEnd} className={`flex h-12 flex-1 items-center justify-center gap-2 rounded-full transition ${RED}`}>
            {hangUpIcon("h-5 w-5")} {t("Decline")}
          </button>
          <button type="button" onClick={onAccept} className="flex h-12 flex-1 items-center justify-center gap-2 rounded-full bg-[#1fa855] transition hover:bg-[#198d47]">
            {video ? icon(CAMERA, "h-5 w-5") : <CallPhoneIcon />} {t("Accept")}
          </button>
        </div>
      </div>
    );
  } else if (small) {
    const shown = above ? null : theirTrack || (talking ? null : mine);
    const round = "h-9 w-9";
    content = (
      <Floating
        key="small"
        start={{ right: true, low: false }}
        high={TOP + 74}
        low={96}
        onPress={() => onSmall(false)}
        className={`pointer-events-auto w-[320px] rounded-2xl bg-[#1b2a31] shadow-2xl ring-1 ring-white/10 ${shown ? "h-[214px]" : ""}`}
      >
        {shown ? <Video key={shown.id} track={shown} className={`absolute inset-0 h-full w-full ${theyShare ? "object-contain" : "object-cover"} ${mirrored(shown) ? "-scale-x-100" : ""}`} /> : null}
        <div className={`flex items-center gap-3 p-3 ${shown ? "absolute inset-x-0 top-0 bg-gradient-to-b from-black/60 to-transparent pb-8" : ""}`}>
          {shown ? null : <Face picture={picture} name={name} className="h-10 w-10 text-[16px]" />}
          <div className="min-w-0 flex-1 leading-5">
            <div className="truncate text-[14px] font-bold">{name}</div>
            <div role="status" className="truncate text-[13px] tabular-nums text-white/75">
              {line}
            </div>
          </div>
          <Button label={t("Back to the call")} size={round} onClick={() => onSmall(false)}>
            {icon(FULL, "h-[18px] w-[18px]")}
          </Button>
        </div>
        <div className={`flex items-center justify-center gap-3 px-3 pb-3 ${shown ? "absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/60 to-transparent pt-8" : ""}`}>
          {muteButton(round, "h-[18px] w-[18px]")}
          {cameraButton(round, "h-[18px] w-[18px]")}
          {myScreen ? (
            <Button label={t("Stop sharing")} look={OFF} size={round} onClick={onStopSharing}>
              {icon(<>{SHARE}{SLASH}</>, "h-[18px] w-[18px]")}
            </Button>
          ) : null}
          <Button label={t("End call")} look={RED} size={round} onClick={onEnd}>
            {hangUpIcon("h-[18px] w-[18px]")}
          </Button>
        </div>
      </Floating>
    );
  } else {
    const hides = `transition duration-200 ${buttonsHidden ? "pointer-events-none opacity-0" : ""}`;
    content = (
      <>
        {largeTrack ? (
          <div className="absolute inset-0">
            <LargePicture key={largeTrack.id} track={largeTrack} mirrored={mirrored(largeTrack)} whole={mineIsLarge ? Boolean(myScreen) : theyShare} />
          </div>
        ) : (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-5 bg-gradient-to-b from-[#1b2c33] to-[#0f191e]">
            <Face picture={picture} name={name} className="h-40 w-40 text-[60px]" />
          </div>
        )}

        <div style={{ paddingTop: TOP }} className={`absolute inset-x-0 top-0 flex items-start gap-4 bg-gradient-to-b from-black/60 to-transparent px-5 pb-12 ${hides}`}>
          <div className="min-w-0 flex-1" role="status">
            <div className="flex items-center gap-2 text-[18px] font-bold leading-6">
              <span className="truncate">{name}</span>
              {theyAreMuted ? (
                <span role="img" aria-label={t("Microphone muted")} title={t("Microphone muted")} className="shrink-0 text-white/75">
                  {icon(<>{MIC}{SLASH}</>, "h-4 w-4")}
                </span>
              ) : null}
            </div>
            <div className="mt-0.5 text-[14px] tabular-nums text-white/80">{line}</div>
          </div>
          <div className="flex gap-2">
            {theirTrack && document.pictureInPictureEnabled ? (
              <Button label={t("Show above other apps")} size="h-10 w-10" onClick={() => void showAbove()}>
                {icon(ABOVE, "h-5 w-5")}
              </Button>
            ) : null}
            <Button label={t("Make the call small")} size="h-10 w-10" onClick={makeSmall}>
              {icon(SMALL, "h-5 w-5")}
            </Button>
            {document.fullscreenEnabled ? (
              <Button label={full ? t("Exit full screen") : t("Full screen")} hint="F" size="h-10 w-10" onClick={toggleFull}>
                {icon(full ? NOT_FULL : FULL, "h-5 w-5")}
              </Button>
            ) : null}
          </div>
        </div>

        {myScreen || (theyShare && theirTrack) ? (
          <div style={{ top: TOP }} className={`absolute left-1/2 flex -translate-x-1/2 items-center gap-3 rounded-full bg-[#1b2a31]/95 px-5 py-2.5 text-[14px] font-semibold shadow-xl ${myScreen ? "" : hides}`}>
            {icon(SHARE, "h-5 w-5")}
            {myScreen ? t("You are sharing your screen") : t("{name} is sharing the screen", { name })}
          </div>
        ) : null}

        {tileTrack ? (
          <Floating
            key="tile"
            start={{ right: true, low: true }}
            high={TOP + 64}
            low={buttonsHidden ? 16 : 104}
            onPress={() => setSwapped((value) => !value)}
            style={tileUpright ? { width: 132, height: 220 } : { width: 248, height: 148 }}
            className="rounded-2xl bg-[#1b2c33] shadow-2xl ring-1 ring-white/15"
          >
            <Video key={tileTrack.id} track={tileTrack} onSize={({ width, height }) => setTileUpright(height > width)} className={`h-full w-full ${tileTrack === myScreen || (tileTrack === theirTrack && theyShare) ? "object-contain" : "object-cover"} ${mirrored(tileTrack) ? "-scale-x-100" : ""}`} />
            <div className={`absolute right-2 top-2 ${hides}`}>
              <Button label={t("Swap the pictures")} look="bg-black/50 text-white hover:bg-black/70" size="h-8 w-8" onClick={() => setSwapped((value) => !value)}>
                {icon(SWAP, "h-4 w-4")}
              </Button>
            </div>
            <div className="absolute bottom-2 left-2 flex max-w-[calc(100%-16px)] items-center gap-1 rounded-full bg-black/50 px-2 py-0.5 text-[12px] font-semibold">
              <span className="truncate">{mineIsLarge ? name : t("You")}</span>
              {!mineIsLarge && muted ? icon(<>{MIC}{SLASH}</>, "h-3 w-3 shrink-0") : null}
            </div>
          </Floating>
        ) : null}

        <div className={`absolute inset-x-0 bottom-0 flex justify-center bg-gradient-to-t from-black/50 to-transparent pb-6 pt-14 ${hides}`}>
          <div className="flex items-center gap-3 rounded-full bg-[#1b2a31]/95 px-4 py-3 shadow-2xl ring-1 ring-white/10">
            {withMenu("sound", muteButton(), t("Choose microphone and speaker"), canChooseSpeaker ? ["audioinput", "audiooutput"] : ["audioinput"])}
            {withMenu("camera", cameraButton(), t("Choose camera"), ["videoinput"])}
            {talking && canShareScreen && !onTouchScreen() ? (
              <Button
                label={myScreen ? t("Stop sharing") : t("Share screen")}
                aria-pressed={Boolean(myScreen)}
                look={myScreen ? OFF : undefined}
                onClick={() => (myScreen ? onStopSharing() : desktopApp?.listScreens ? setChoosingScreen(true) : onShare())}
              >
                {icon(<>{SHARE}{myScreen ? SLASH : null}</>, "h-6 w-6")}
              </Button>
            ) : null}
            <Button label={t("End call")} look={RED} size="h-[52px] w-[72px]" onClick={onEnd}>
              {hangUpIcon("h-6 w-6")}
            </Button>
          </div>
        </div>

        {choosingScreen ? (
          <ShareChooser
            onClose={() => setChoosingScreen(false)}
            onChoose={(id) => {
              setChoosingScreen(false);
              onShare(id);
            }}
          />
        ) : null}
      </>
    );
  }

  return (
    <div
      ref={root}
      tabIndex={-1}
      data-call-window={ringing ? "ringing" : small ? "small" : "large"}
      className={`always-light-colors fixed inset-0 z-50 select-none overflow-hidden text-white outline-none ${large ? "bg-[#0f191e]" : "pointer-events-none"} ${large && buttonsHidden ? "cursor-none" : ""}`}
      onPointerMove={(event) => (event.movementX || event.movementY) && wake()}
      onPointerDown={(event) => {
        wake();
        if (menu && !(event.target as Element).closest("[data-call-menu]")) setMenu(null);
      }}
      onFocus={wake}
      onDoubleClick={(event) => large && !choosingScreen && document.fullscreenEnabled && !(event.target as Element).closest("button, [role=menu]") && toggleFull()}
    >
      {forAbove}
      {content}
    </div>
  );
}
