import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { withDownloadName } from "./messageLinks";

// Shows photos, videos, sound files and PDFs from a chat inside the app instead
// of in the browser.

const PdfPages = lazy(() => import("./PdfPages"));

type ViewerKind = "image" | "video" | "audio" | "pdf";
export type ViewerItem = { kind: ViewerKind; url: string; name: string; link: HTMLElement };

const KIND_BY_EXTENSION: Record<string, ViewerKind> = {
  pdf: "pdf",
  mp4: "video", m4v: "video", mov: "video", webm: "video",
  mp3: "audio", m4a: "audio", wav: "audio", ogg: "audio", aac: "audio",
};

function readItem(link: HTMLAnchorElement): ViewerItem | null {
  const picture = link.querySelector<HTMLImageElement>("img[data-attachment-image]");
  if (picture?.src) {
    const name = link.closest("[data-file-name]")?.getAttribute("data-file-name") || "Photo";
    return { kind: "image", url: picture.src, name, link };
  }

  if (link.getAttribute("data-attachment") !== "file") return null;
  const name = link.getAttribute("download") || "";
  const kind = KIND_BY_EXTENSION[name.split(".").pop()?.toLowerCase() || ""];
  if (!kind) return null;

  // A message can point anywhere, so only files from the chat's own storage are opened.
  const url = new URL(link.href);
  const stored = url.protocol === "https:" && url.pathname.includes("/storage/v1/object/public/");
  if (!stored) return null;
  url.searchParams.delete("download");
  return { kind, url: url.href, name, link };
}

/** What a click in the chat should open here, with its neighbours, or null to leave the click alone. */
export function viewerItemsFromClick(target: EventTarget | null, chat: HTMLElement): { items: ViewerItem[]; index: number } | null {
  const link = target instanceof Element ? target.closest<HTMLAnchorElement>("a[href]") : null;
  const clicked = link && readItem(link);
  if (!clicked) return null;
  if (clicked.kind === "pdf" || clicked.kind === "audio") return { items: [clicked], index: 0 };

  const items = Array.from(chat.querySelectorAll<HTMLAnchorElement>("[data-attachment] a[href], a[data-attachment][href]"))
    .map(readItem)
    .filter((item): item is ViewerItem => item?.kind === "image" || item?.kind === "video");
  const index = items.findIndex((item) => item.link === link);
  return index < 0 ? { items: [clicked], index: 0 } : { items, index };
}

const BUTTON =
  "flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-white/90 transition hover:bg-white/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white disabled:opacity-30";

function Icon({ path }: { path: string }) {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={path} />
    </svg>
  );
}

const ZOOMS = [1, 1.5, 2, 3];
const HISTORY_MARK = "elelanyViewer";

export function AttachmentViewer({ items, startIndex, onClose }: { items: ViewerItem[]; startIndex: number; onClose: () => void }) {
  const [index, setIndex] = useState(startIndex);
  const [zoomStep, setZoomStep] = useState(0);
  const [failed, setFailed] = useState(false);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const item = items[index];
  const zoom = ZOOMS[zoomStep];
  const zoomable = !failed && (item.kind === "image" || item.kind === "pdf");
  // The Mac app's window buttons float over the top of the page.
  const onMacDesktop = (window as unknown as { elelany?: { platform?: string } }).elelany?.platform === "darwin";

  const show = (next: number) => {
    if (next < 0 || next >= items.length) return;
    setIndex(next);
    setZoomStep(0);
    setFailed(false);
  };

  // The phone's back button closes the viewer instead of leaving the app.
  const close = () => {
    if (window.history.state?.[HISTORY_MARK]) window.history.back();
    else onClose();
  };

  useEffect(() => {
    if (!window.history.state?.[HISTORY_MARK]) window.history.pushState({ [HISTORY_MARK]: true }, "");
    window.addEventListener("popstate", onClose);
    const before = document.activeElement as HTMLElement | null;
    dialogRef.current?.focus();
    return () => {
      window.removeEventListener("popstate", onClose);
      before?.focus?.({ preventScroll: true });
    };
  }, []);

  useEffect(() => {
    // Runs before the app's own shortcuts, so Escape does not also close the chat.
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
      else if (event.key === "ArrowLeft" && item.kind === "image") show(index - 1);
      else if (event.key === "ArrowRight" && item.kind === "image") show(index + 1);
      else return;
      event.preventDefault();
      event.stopPropagation();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [index, item.kind]);

  const closeOnBackdrop = (event: React.MouseEvent) => {
    if (event.target === event.currentTarget) close();
  };

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={item.name}
      tabIndex={-1}
      // Below the call window (z-50), so an incoming call stays visible.
      className="attachment-viewer fixed inset-0 z-[45] flex flex-col bg-slate-950 text-white outline-none"
      style={{ paddingTop: onMacDesktop ? 30 : "env(safe-area-inset-top)", paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      <div className="flex shrink-0 items-center gap-1 px-2 py-2 sm:px-4">
        <div className="min-w-0 flex-1 px-2">
          <div className="truncate text-[15px] font-semibold">{item.name}</div>
          {items.length > 1 ? <div className="text-[13px] text-white/60">{index + 1} of {items.length}</div> : null}
        </div>
        {zoomable ? (
          <>
            <button type="button" className={BUTTON} title="Zoom out" aria-label="Zoom out" disabled={zoomStep === 0} onClick={() => setZoomStep(zoomStep - 1)}>
              <Icon path="M5 12h14" />
            </button>
            <button type="button" className={BUTTON} title="Zoom in" aria-label="Zoom in" disabled={zoomStep === ZOOMS.length - 1} onClick={() => setZoomStep(zoomStep + 1)}>
              <Icon path="M5 12h14M12 5v14" />
            </button>
          </>
        ) : null}
        <a className={BUTTON} title="Download" aria-label="Download" href={withDownloadName(item.url, item.name)} download={item.name} target="_blank" rel="noopener noreferrer">
          <Icon path="M12 4v11m0 0 4.5-4.5M12 15l-4.5-4.5M5 20h14" />
        </a>
        <button type="button" className={BUTTON} title="Close" aria-label="Close" onClick={close}>
          <Icon path="M6 6l12 12M18 6 6 18" />
        </button>
      </div>

      <div
        className="relative min-h-0 flex-1"
        onTouchStart={(event) => {
          const touch = event.touches[0];
          touchStartRef.current = event.touches.length === 1 && zoomStep === 0 && item.kind === "image" ? { x: touch.clientX, y: touch.clientY } : null;
        }}
        onTouchEnd={(event) => {
          const start = touchStartRef.current;
          touchStartRef.current = null;
          if (!start || event.touches.length) return;
          const moved = event.changedTouches[0].clientX - start.x;
          if (Math.abs(moved) > 60 && Math.abs(moved) > Math.abs(event.changedTouches[0].clientY - start.y) * 1.5) show(index + (moved < 0 ? 1 : -1));
        }}
      >
        {failed ? (
          <div className="grid h-full place-items-center px-6 text-center text-[16px] leading-6 text-white/80" onClick={closeOnBackdrop}>
            <div>
              This file can't be shown here.
              <br />
              Use the download button above to open it with another app.
            </div>
          </div>
        ) : item.kind === "pdf" ? (
          <Suspense fallback={<div className="grid h-full place-items-center text-[15px] text-white/70">Opening…</div>}>
            <PdfPages url={item.url} zoom={zoom} onFail={() => setFailed(true)} />
          </Suspense>
        ) : item.kind === "image" ? (
          <div className="flex h-full w-full overflow-auto" onClick={closeOnBackdrop}>
            <img
              key={item.url}
              src={item.url}
              alt={item.name}
              draggable={false}
              onError={() => setFailed(true)}
              onClick={() => setZoomStep(zoomStep ? 0 : 2)}
              className={`m-auto shrink-0 object-contain ${zoomStep ? "cursor-zoom-out" : "cursor-zoom-in"}`}
              style={zoomStep ? { width: `${zoom * 100}%`, maxWidth: "none" } : { maxWidth: "100%", maxHeight: "100%" }}
            />
          </div>
        ) : (
          <div className="flex h-full w-full items-center justify-center p-3" onClick={closeOnBackdrop}>
            {item.kind === "video" ? (
              <video key={item.url} src={item.url} controls autoPlay playsInline onError={() => setFailed(true)} className="max-h-full max-w-full" />
            ) : (
              <audio key={item.url} src={item.url} controls autoPlay onError={() => setFailed(true)} className="w-full max-w-[480px]" />
            )}
          </div>
        )}

        {index > 0 ? (
          <button type="button" className={`${BUTTON} absolute left-2 top-1/2 -translate-y-1/2 bg-slate-900/70`} title="Previous" aria-label="Previous" onClick={() => show(index - 1)}>
            <Icon path="M15 5l-7 7 7 7" />
          </button>
        ) : null}
        {index < items.length - 1 ? (
          <button type="button" className={`${BUTTON} absolute right-2 top-1/2 -translate-y-1/2 bg-slate-900/70`} title="Next" aria-label="Next" onClick={() => show(index + 1)}>
            <Icon path="M9 5l7 7-7 7" />
          </button>
        ) : null}
      </div>
    </div>
  );
}
