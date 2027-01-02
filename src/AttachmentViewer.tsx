import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import type { AttachmentItem } from "./attachmentItems";
import { plainFileUrl } from "./chatFiles";
import { t } from "./language";
import { withDownloadName } from "./messageLinks";
import { usePressOutside } from "./pressOutside";
import { PHOTO_GAP, usePictureGestures } from "./pictureGestures";
import { onTouchScreen } from "./platform";
import type { MessageRow } from "./types";
import { VideoPlayer } from "./VideoPlayer";

// Shows photos, videos, sound files and PDFs from a chat inside the app, laid
// out like WhatsApp's: actions on top, the chat's other files at the bottom.

const PdfPages = lazy(() => import("./PdfPages"));

const ICONS = {
  back: "M15 5l-7 7 7 7",
  next: "M9 5l7 7-7 7",
  share: "M12 15V3.5m0 0L8.5 7M12 3.5 15.5 7M8 10H6v10.5h12V10h-2",
  more: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M8 12h.01M12 12h.01M16 12h.01",
  trash: "M4.5 6.5h15M9.5 6.5V4h5v2.5M6.5 6.5l1 14h9l1-14M10 10.5v6M14 10.5v6",
  star: "M12 3.8l2.5 5.3 5.8.8-4.2 4 1 5.8-5.1-2.8-5.1 2.8 1-5.8-4.2-4 5.8-.8z",
  draw: "M3.5 12.5C7 9 10 6 11.500 6.500c1.500.8-5.500 7-4 8 1.500.8 6-6 7.500-5 1.300 1-4.500 6-3 7 1.300.8 3.500-3.500 5-2.800 1 .8-1 2.800 3.500 3.300",
  forward: "M13.500 5l7 6.500-7 6.500v-4C8.500 14 5.500 15.500 3.500 19c.3-5.500 3.500-9.500 10-10z",
  download: "M12 4v10.500m0 0 4-4m-4 4-4-4M8 8.500H4.500v11.500h15V8.500H16",
  react: "M20.500 11a8.500 8.500 0 1 1-6-7.100M8.500 14.500c1.800 2.300 5.200 2.300 7 0M9 10h.01M15 10h.01M19 2.500v5M16.500 5h5",
  document: "M6 3h8l4 4v14H6zM14 3v4h4",
  sound: "M9 18V6l10-2v12M9 18a2.500 2.500 0 1 1-2.500-2.500A2.500 2.500 0 0 1 9 18zM19 16a2.500 2.500 0 1 1-2.500-2.500A2.500 2.500 0 0 1 19 16z",
  play: "M8 5.500v13l10.500-6.500z",
};

function Icon({ name, filled }: { name: keyof typeof ICONS; filled?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={ICONS[name]} />
    </svg>
  );
}

const TOP_BUTTON =
  "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-slate-800 transition hover:bg-shade/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-slate-400";
const BOTTOM_BUTTON =
  "h-9 shrink-0 rounded-lg border border-slate-200 bg-white px-3.5 text-[15px] font-medium text-slate-800 shadow-sm transition hover:bg-slate-50";

const ZOOMS = [1, 1.5, 2, 3];
/** Marks the step in the browser history that an open file takes. */
export const VIEWER_STEP = "elelanyViewer";

type DesktopApi = { platform?: string; shareFile?: (url: string, name: string) => Promise<boolean> };
const desktop = () => (window as unknown as { elelany?: DesktopApi }).elelany;

function canShare(): boolean {
  if (desktop()) return desktop()?.platform === "darwin" && Boolean(desktop()?.shareFile);
  try {
    return Boolean(navigator.canShare?.({ files: [new File(["x"], "x.png", { type: "image/png" })] }));
  } catch {
    return false;
  }
}

function Thumbnail({ item }: { item: AttachmentItem }) {
  if (item.kind === "image") return <img src={item.url} alt="" loading="lazy" draggable={false} className="h-full w-full object-cover" />;
  if (item.poster) {
    return (
      <span className="relative block h-full w-full">
        <img src={item.poster} alt="" loading="lazy" draggable={false} className="h-full w-full object-cover" />
        <span className="absolute inset-0 flex items-center justify-center text-white drop-shadow">
          <Icon name="play" filled />
        </span>
      </span>
    );
  }
  return (
    <span className="flex h-full w-full items-center justify-center text-slate-400">
      <Icon name={item.kind === "pdf" ? "document" : item.kind === "audio" ? "sound" : "play"} />
    </span>
  );
}

type Props = {
  /** Oldest first. */
  items: AttachmentItem[];
  startKey: string;
  loadingItems: boolean;
  currentUserId: string;
  starredIds: string[];
  reactionEmojis: string[];
  /** While another window lies on top, the keyboard belongs to that one. */
  paused: boolean;
  renderAvatar: (message: MessageRow) => ReactNode;
  renderEmoji: (emoji: string) => ReactNode;
  formatTime: (value: string) => string;
  reactionsOf: (messageId: string) => Array<{ user_id: string; emoji: string }>;
  onReact: (messageId: string, emoji: string) => void;
  onRemoveReaction: (messageId: string) => void;
  onToggleStar: (messageId: string) => void;
  onForward: (message: MessageRow) => void;
  onDelete: (message: MessageRow) => void;
  onReply: (message: MessageRow) => void;
  onQuote: (message: MessageRow) => void;
  onDraw: (picture: Blob) => void;
  onClose: () => void;
};

export function AttachmentViewer(props: Props) {
  const { items, currentUserId, starredIds, paused, onClose } = props;
  const [currentKey, setCurrentKey] = useState(props.startKey);
  const [zoomStep, setZoomStep] = useState(0);
  const [turned, setTurned] = useState({ key: "", times: 0 });
  const [failed, setFailed] = useState(false);
  const [popup, setPopup] = useState<"more" | "react" | null>(null);
  usePressOutside(popup !== null, (target) => target.closest("[data-popup]"), () => setPopup(null));
  const [allMediaOpen, setAllMediaOpen] = useState(false);
  const [starredOnly, setStarredOnly] = useState(false);
  const [notice, setNotice] = useState("");
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const currentThumbRef = useRef<HTMLButtonElement | null>(null);
  const areaRef = useRef<HTMLDivElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const pictureRef = useRef<HTMLDivElement | null>(null);
  const groundRef = useRef<HTMLDivElement | null>(null);
  const topBarRef = useRef<HTMLDivElement | null>(null);
  const bottomBarRef = useRef<HTMLDivElement | null>(null);
  const lastIndexRef = useRef(0);
  const preparedShareRef = useRef<{ key: string; file: File } | null>(null);

  // A deleted file disappears from the list: move on to its neighbour.
  const found = items.findIndex((entry) => entry.key === currentKey);
  const index = found >= 0 ? found : Math.min(lastIndexRef.current, items.length - 1);
  const item = items[index] as AttachmentItem | undefined;

  useEffect(() => {
    lastIndexRef.current = index;
    if (item && item.key !== currentKey) setCurrentKey(item.key);
  }, [index, item?.key]);

  const show = (next: number) => {
    if (!items[next]) return;
    setCurrentKey(items[next].key);
    setAllMediaOpen(false);
  };

  useEffect(() => {
    setZoomStep(0);
    setFailed(false);
    setPopup(null);
    setNotice("");
  }, [currentKey]);

  useEffect(() => {
    currentThumbRef.current?.scrollIntoView({ inline: "center", block: "nearest" });
  }, [currentKey, items.length, allMediaOpen]);

  // Going back closes the viewer instead of leaving the chat or the app.
  const close = () => {
    if (window.history.state?.[VIEWER_STEP]) window.history.back();
    else onClose();
  };

  useEffect(() => {
    if (!window.history.state?.[VIEWER_STEP]) window.history.pushState({ ...window.history.state, [VIEWER_STEP]: true }, "");
    window.addEventListener("popstate", onClose);
    const before = document.activeElement as HTMLElement | null;
    dialogRef.current?.focus();
    return () => {
      window.removeEventListener("popstate", onClose);
      // Reply has already moved the cursor into the message box: leave it there.
      if (document.activeElement === document.body) before?.focus?.({ preventScroll: true });
    };
  }, []);

  useEffect(() => {
    if (!items.length) close();
  }, [items.length]);

  // With a finger the photo follows the fingers. A mouse keeps its click that zooms.
  const byFinger = onTouchScreen() && item?.kind === "image" && !failed;
  const gestures = usePictureGestures({
    active: byFinger && !allMediaOpen,
    pictureKey: item?.key || "",
    area: areaRef,
    picture: pictureRef,
    around: () => [groundRef.current, topBarRef.current, bottomBarRef.current].filter((part) => part !== null),
    track: trackRef,
    hasSide: (step) => Boolean(items[index + step]),
    onSide: (step) => flushSync(() => show(index + step)),
    onClose: close,
    findOrigin: () => {
      const inChat = document.querySelector(`[data-message-id="${CSS.escape(String(item?.message.id))}"]`);
      const photo = [...(inChat?.querySelectorAll<HTMLElement>("img[data-attachment-image]") || [])].find((image) => plainFileUrl(image.getAttribute("src") || "") === plainFileUrl(item?.url || ""));
      const place = photo?.getBoundingClientRect();
      return photo && place && place.bottom > 60 && place.top < window.innerHeight - 60 ? photo : null;
    },
  });

  useEffect(() => {
    if (paused) return;
    // Runs before the app's own shortcuts, so Escape does not also close the chat.
    const onKey = (event: KeyboardEvent) => {
      const slider = event.target instanceof HTMLInputElement;
      if (event.key === "Escape") {
        if (popup) setPopup(null);
        else if (allMediaOpen) setAllMediaOpen(false);
        else close();
      } else if (event.key === "ArrowLeft" && !slider) show(index - 1);
      else if (event.key === "ArrowRight" && !slider) show(index + 1);
      else return;
      event.preventDefault();
      event.stopPropagation();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  });

  if (!item) return null;

  const { message } = item;
  const messageId = String(message.id);
  const mine = message.sender_id === currentUserId;
  const starred = starredIds.includes(messageId);
  const reactions = props.reactionsOf(messageId);
  const myReaction = reactions.find((reaction) => reaction.user_id === currentUserId)?.emoji;
  const isImage = item.kind === "image" && !failed;
  const zoomable = !failed && (item.kind === "image" || item.kind === "pdf");
  const onMacDesktop = desktop()?.platform === "darwin";
  const zoom = ZOOMS[zoomStep];
  const turns = turned.key === item.key ? turned.times : 0;

  const loadFile = async () => {
    const response = await fetch(item.url);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.blob();
  };

  const share = async () => {
    setPopup(null);
    try {
      const nativeShare = desktop()?.shareFile;
      if (nativeShare) {
        setNotice(t("Preparing…"));
        setNotice((await nativeShare(item.url, item.name)) ? "" : t("This file could not be shared."));
        return;
      }
      if (preparedShareRef.current?.key !== item.key) {
        setNotice(t("Preparing…"));
        const blob = await loadFile();
        preparedShareRef.current = { key: item.key, file: new File([blob], item.name, { type: blob.type }) };
      }
      await navigator.share({ files: [preparedShareRef.current.file] });
      setNotice("");
    } catch (error) {
      const name = (error as Error).name;
      // Large files can take longer than the browser lets a click count for.
      if (name === "NotAllowedError" && preparedShareRef.current?.key === item.key) setNotice(t("Ready. Press Share once more."));
      else setNotice(name === "AbortError" ? "" : t("This file could not be shared."));
    }
  };

  const draw = async () => {
    setPopup(null);
    setNotice(t("Opening the drawing tools…"));
    try {
      const picture = await loadFile();
      close();
      props.onDraw(picture);
    } catch {
      setNotice(t("This picture could not be opened for drawing."));
    }
  };

  const closeThen = (action: (message: MessageRow) => void) => {
    close();
    action(message);
  };

  const menuItem = (label: string, action: () => void, className = "") => (
    <button
      type="button"
      onClick={action}
      className={`block w-full px-4 py-2.5 text-left text-[15px] text-slate-800 transition hover:bg-slate-100 disabled:opacity-40 ${className}`}
    >
      {label}
    </button>
  );

  const shareable = canShare();
  const listed = starredOnly ? items.filter((entry) => starredIds.includes(String(entry.message.id))) : items;

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={item.name}
      tabIndex={-1}
      // Below the forward (z-40) and call (z-50) windows, so those open on top.
      className="attachment-viewer fixed inset-0 z-[39] flex flex-col text-slate-900 outline-none"
    >
      <div ref={groundRef} className="absolute inset-0 bg-white" />
      <div
        ref={topBarRef}
        className="relative z-10 flex shrink-0 items-center gap-0.5 border-b border-slate-300 bg-[#f1f2f4] dark:bg-ground px-1 pb-1.5 pt-1.5 sm:gap-1 sm:px-3"
        // The Mac app's window buttons float over the top of the page.
        style={{ paddingTop: onMacDesktop ? 34 : "max(6px, env(safe-area-inset-top))" }}
      >
        <button type="button" className={TOP_BUTTON} title={t("Back")} aria-label={t("Back")} onClick={() => (allMediaOpen ? setAllMediaOpen(false) : close())}>
          <Icon name="back" />
        </button>
        {allMediaOpen ? (
          <div className="flex min-w-0 flex-1 items-center justify-between gap-2 pr-2">
            <div className="truncate text-[17px] font-semibold">{t("All media")}</div>
            <button type="button" aria-pressed={starredOnly} className={`${BOTTOM_BUTTON} ${starredOnly ? "!border-slate-800" : ""}`} onClick={() => setStarredOnly(!starredOnly)}>
              {t("Starred only")}
            </button>
          </div>
        ) : (
          <>
            <div className="hidden shrink-0 sm:block">{props.renderAvatar(message)}</div>
            <div className="min-w-0 flex-1 px-1.5 sm:px-2">
              <div className="truncate text-[15px] font-semibold leading-5">{mine ? t("You") : message.profiles?.display_name || t("User")}</div>
              <div className="truncate text-[12px] leading-4 text-slate-500 sm:text-[13px]">{props.formatTime(message.created_at)}</div>
            </div>
            {shareable ? (
              <button type="button" className={`${TOP_BUTTON} max-sm:hidden`} title={t("Share")} aria-label={t("Share")} onClick={() => void share()}>
                <Icon name="share" />
              </button>
            ) : null}
            <div className="relative" data-popup>
              <button type="button" className={TOP_BUTTON} title={t("More")} aria-label={t("More")} aria-expanded={popup === "more"} onClick={() => setPopup(popup === "more" ? null : "more")}>
                <Icon name="more" />
              </button>
              {popup === "more" ? (
                <div className="absolute right-0 top-full mt-1 w-[210px] overflow-hidden rounded-xl border border-slate-200 bg-white py-1 shadow-xl">
                  {zoomable && zoomStep < ZOOMS.length - 1 ? menuItem(t("Zoom in"), () => (byFinger ? gestures.current?.zoomBy(1.6) : setZoomStep(zoomStep + 1))) : null}
                  {zoomable && (byFinger || zoomStep > 0) ? menuItem(t("Zoom out"), () => (byFinger ? gestures.current?.zoomBy(1 / 1.6) : setZoomStep(zoomStep - 1))) : null}
                  {isImage ? menuItem(t("Rotate"), () => setTurned({ key: item.key, times: turns + 1 })) : null}
                  {menuItem(t("Quote"), () => closeThen(props.onQuote))}
                  {shareable ? menuItem(t("Share"), () => void share(), "sm:hidden") : null}
                  {isImage ? menuItem(t("Draw"), () => void draw(), "sm:hidden") : null}
                  {mine ? menuItem(t("Delete"), () => { setPopup(null); props.onDelete(message); }, "sm:hidden") : null}
                  <div className="mt-1 truncate border-t border-slate-100 px-4 py-2 text-[13px] text-slate-500" title={item.name}>{item.name}</div>
                </div>
              ) : null}
            </div>
            {mine ? (
              <button type="button" className={`${TOP_BUTTON} max-sm:hidden`} title={t("Delete")} aria-label={t("Delete")} onClick={() => props.onDelete(message)}>
                <Icon name="trash" />
              </button>
            ) : null}
            <button type="button" className={TOP_BUTTON} title={starred ? t("Remove star") : t("Star")} aria-label={t("Star")} aria-pressed={starred} onClick={() => props.onToggleStar(messageId)}>
              <span className={starred ? "text-amber-400" : ""}>
                <Icon name="star" filled={starred} />
              </span>
            </button>
            {isImage ? (
              <button type="button" className={`${TOP_BUTTON} max-sm:hidden`} title={t("Draw")} aria-label={t("Draw")} onClick={() => void draw()}>
                <Icon name="draw" />
              </button>
            ) : null}
            <button type="button" className={TOP_BUTTON} title={t("Forward")} aria-label={t("Forward")} onClick={() => props.onForward(message)}>
              <Icon name="forward" />
            </button>
            <a className={TOP_BUTTON} title={t("Download")} aria-label={t("Download")} href={withDownloadName(item.url, item.name)} download={item.name} target="_blank" rel="noopener noreferrer">
              <Icon name="download" />
            </a>
          </>
        )}
      </div>

      {allMediaOpen ? (
        <div className="relative min-h-0 flex-1 overflow-y-auto p-3">
          {listed.length ? (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(104px,1fr))] gap-2">
              {[...listed].reverse().map((entry) => (
                <button
                  key={entry.key}
                  type="button"
                  title={entry.name}
                  aria-label={entry.name}
                  onClick={() => show(items.indexOf(entry))}
                  className="relative aspect-square overflow-hidden rounded-lg border border-slate-200 bg-slate-50"
                >
                  <Thumbnail item={entry} />
                  {entry.kind === "image" || entry.poster ? null : (
                    <span className="absolute inset-x-1.5 bottom-1 truncate text-[12px] text-slate-600">{entry.name}</span>
                  )}
                  {starredIds.includes(String(entry.message.id)) ? (
                    <span className="absolute right-1 top-1 text-amber-400"><Icon name="star" filled /></span>
                  ) : null}
                </button>
              ))}
            </div>
          ) : (
            <div className="grid h-full place-items-center text-[15px] text-slate-500">{t("No starred files in this chat yet.")}</div>
          )}
        </div>
      ) : (
        <div
          ref={areaRef}
          className={`relative min-h-0 flex-1 ${byFinger ? "touch-none select-none" : ""}`}
        >
          {failed ? (
            <div className="grid h-full place-items-center px-6 text-center text-[16px] leading-6 text-slate-600">
              <div>
                {t("This file can't be shown here.")}
                <br />
                {t("Use the download button above to open it with another app.")}
              </div>
            </div>
          ) : item.kind === "pdf" ? (
            <Suspense fallback={<div className="grid h-full place-items-center text-[15px] text-slate-500">{t("Opening…")}</div>}>
              <PdfPages key={item.key} url={item.url} zoom={zoom} onFail={() => setFailed(true)} />
            </Suspense>
          ) : byFinger ? (
            // The photos before and after lie beside this one. Each keeps its element when it becomes the open one,
            // so nothing is loaded or drawn anew at the end of a swipe.
            <div ref={trackRef} className="absolute inset-0 will-change-transform">
              {[-1, 0, 1].map((step) => {
                const entry = items[index + step];
                if (!entry) return null;
                const sideways = step === 0 && turns % 2 === 1;
                return (
                  <div
                    key={entry.key}
                    ref={step ? undefined : pictureRef}
                    aria-hidden={step ? true : undefined}
                    data-photo={step}
                    className="absolute inset-y-0 flex w-full"
                    style={{ containerType: "size", left: `calc(${step} * (100% + ${PHOTO_GAP}px))` }}
                  >
                    {entry.kind === "image" ? (
                      <img
                        src={entry.url}
                        alt={step ? "" : entry.name}
                        decoding="sync"
                        draggable={false}
                        onError={step ? undefined : () => setFailed(true)}
                        data-sideways={sideways || undefined}
                        className="m-auto shrink-0 object-contain"
                        style={{
                          ...(sideways ? { maxWidth: "100cqh", maxHeight: "100cqw" } : { maxWidth: "100%", maxHeight: "100%" }),
                          transform: step === 0 && turns ? `rotate(${turns * 90}deg)` : undefined,
                        }}
                      />
                    ) : (
                      <div className="m-auto h-40 w-40 overflow-hidden rounded-2xl bg-slate-100">
                        <Thumbnail item={entry} />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : item.kind === "image" ? (
            <div className="flex h-full w-full overflow-auto" style={{ containerType: "size" }}>
              <img
                key={item.key}
                src={item.url}
                alt={item.name}
                draggable={false}
                onError={() => setFailed(true)}
                data-sideways={turns % 2 ? true : undefined}
                onClick={() => setZoomStep(zoomStep ? 0 : 2)}
                className={`m-auto shrink-0 object-contain ${zoomStep ? "cursor-zoom-out" : "cursor-zoom-in"}`}
                style={{
                  ...(zoomStep
                    ? { width: `${zoom * 100}%`, maxWidth: "none" }
                    : // Turned sideways, the picture's width has to fit the height and the other way round.
                      turns % 2 ? { maxWidth: "100cqh", maxHeight: "100cqw" } : { maxWidth: "100%", maxHeight: "100%" }),
                  transform: turns ? `rotate(${turns * 90}deg)` : undefined,
                }}
              />
            </div>
          ) : (
            <div className="flex h-full w-full items-center justify-center">
              {item.kind === "video" ? (
                <VideoPlayer key={item.key} url={item.url} onFail={() => setFailed(true)} />
              ) : (
                <audio key={item.key} src={item.url} controls autoPlay onError={() => setFailed(true)} className="w-full max-w-[480px] px-3" />
              )}
            </div>
          )}

          {notice ? (
            <div role="status" className="absolute left-1/2 top-3 -translate-x-1/2 whitespace-nowrap rounded-full bg-slate-800 px-4 py-2 text-[14px] text-white shadow-lg">{notice}</div>
          ) : null}

          {([[-1, t("Previous"), "back", "left-2"], [1, t("Next"), "next", "right-2"]] as const).map(([step, label, icon, side]) =>
            items[index + step] ? (
              <button
                key={label}
                type="button"
                title={label}
                aria-label={label}
                onClick={() => show(index + step)}
                className={`${TOP_BUTTON} absolute top-1/2 -translate-y-1/2 !rounded-full border border-slate-200 bg-white/90 shadow max-sm:hidden ${side}`}
              >
                <Icon name={icon} />
              </button>
            ) : null
          )}
        </div>
      )}

      {allMediaOpen ? null : (
        <div
          ref={bottomBarRef}
          className="relative z-10 flex shrink-0 flex-wrap items-center gap-2 border-t border-slate-300 bg-white px-2 pt-2 sm:flex-nowrap sm:px-3"
          style={{ paddingBottom: "max(8px, var(--phone-bottom))" }}
        >
          <button type="button" className={BOTTOM_BUTTON} onClick={() => setAllMediaOpen(true)}>{t("All media")}</button>
          <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto p-1 [scrollbar-width:none] max-sm:order-first max-sm:basis-full">
            {props.loadingItems ? <span className="shrink-0 px-1 text-[13px] text-slate-400">{t("Loading…")}</span> : null}
            {items.map((entry) => (
              <button
                key={entry.key}
                ref={entry.key === item.key ? currentThumbRef : undefined}
                type="button"
                title={entry.name}
                aria-label={entry.name}
                aria-current={entry.key === item.key}
                onClick={() => setCurrentKey(entry.key)}
                className={`h-10 shrink-0 overflow-hidden rounded-md bg-slate-100 ${entry.key === item.key ? "w-14" : "w-10 border border-slate-200"}`}
                style={entry.key === item.key ? { boxShadow: "0 0 0 1.5px rgb(var(--surface)), 0 0 0 3.5px var(--accent-400, #fb923c)" } : undefined}
              >
                <Thumbnail item={entry} />
              </button>
            ))}
          </div>
          <div className="relative ml-auto shrink-0" data-popup>
            <button
              type="button"
              title={t("Reaction")}
              aria-label={t("Reaction")}
              aria-expanded={popup === "react"}
              onClick={() => setPopup(popup === "react" ? null : "react")}
              className={`${BOTTOM_BUTTON} flex items-center gap-1 !px-2 [&>svg]:h-5 [&>svg]:w-5`}
            >
              {reactions.length ? Array.from(new Set(reactions.map((reaction) => reaction.emoji))).slice(0, 3).map((emoji) => <span key={emoji}>{props.renderEmoji(emoji)}</span>) : <Icon name="react" />}
              {reactions.length > 1 ? <span className="text-[13px]">{reactions.length}</span> : null}
            </button>
            {popup === "react" ? (
              <div className="absolute bottom-full right-0 z-10 mb-2 flex w-max max-w-[calc(100vw-24px)] gap-1 rounded-2xl border border-slate-200 bg-white p-2 shadow-xl max-sm:-right-[150px]">
                {props.reactionEmojis.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    aria-label={t("React with {emoji}", { emoji })}
                    aria-pressed={emoji === myReaction}
                    onClick={() => {
                      if (emoji === myReaction) props.onRemoveReaction(messageId);
                      else props.onReact(messageId, emoji);
                      setPopup(null);
                    }}
                    className={`flex h-10 w-10 min-w-0 items-center justify-center rounded-xl transition hover:bg-slate-100 ${emoji === myReaction ? "bg-slate-200" : ""}`}
                  >
                    {props.renderEmoji(emoji)}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
          <button type="button" className={BOTTOM_BUTTON} onClick={() => closeThen(props.onReply)}>{t("Reply")}</button>
          <button type="button" onClick={close} className="h-9 shrink-0 rounded-lg px-4 text-[15px] font-semibold text-white shadow-sm transition hover:brightness-95" style={{ background: "var(--accent-400, #fb923c)" }}>
            {t("Done")}
          </button>
        </div>
      )}
    </div>
  );
}
