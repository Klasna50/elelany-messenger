import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { BubbleCopy } from "./BubbleCopy";
import { t } from "./language";
import { ActionIcon, type MessageAction } from "./messageActions";
import { usePressOutside } from "./pressOutside";
import { scrollSideways } from "./reactionPanel";

// What a finger held on a message brings up, as in WhatsApp: the message comes forward, the chat behind it blurs,
// the emojis stand above it and the menu below.

const GAP = 8;
const MS = 220;
const EASE = "cubic-bezier(0.2, 0.9, 0.3, 1)";
/** A long message shows at least this much of itself. */
const LEAST = 90;

const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function MessageHoldMenu({
  bubble,
  mine,
  emojis,
  ownEmoji,
  renderEmoji,
  actions,
  emojiChoice,
  onReact,
  onRemoveReaction,
  onClose,
}: {
  /** The message in the chat. It hides while its copy is in front. */
  bubble: HTMLElement;
  mine: boolean;
  emojis: string[];
  /** How the person has reacted already. */
  ownEmoji?: string;
  renderEmoji: (emoji: string) => ReactNode;
  actions: MessageAction[];
  /** Where the quick emojis are chosen. It takes the menu's place. */
  emojiChoice: ReactNode;
  onReact: (emoji: string) => void;
  onRemoveReaction: () => void;
  onClose: () => void;
}) {
  const [from] = useState(() => bubble.getBoundingClientRect());
  const [choosing, setChoosing] = useState(false);
  const [place, setPlace] = useState<{ top: number; height: number; isCut: boolean; menuHeight: number } | null>(null);
  const screenRef = useRef<HTMLDivElement | null>(null);
  const copyRef = useRef<HTMLDivElement | null>(null);
  const barRef = useRef<HTMLDivElement | null>(null);
  const rowRef = useRef<HTMLDivElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const isLeaving = useRef(false);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  /** Puts the message back to where it came from first. */
  const leave = () => {
    if (isLeaving.current) return;
    isLeaving.current = true;
    if (calm() || !place) return closeRef.current();
    const timing = { duration: 150, easing: "ease-out", fill: "forwards" } as const;
    screenRef.current?.firstElementChild?.animate([{ opacity: 1 }, { opacity: 0 }], timing);
    for (const part of [barRef.current, menuRef.current]) part?.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: "scale(0.85)" }], timing);
    copyRef.current?.animate([{ transform: "none" }, { transform: `translateY(${from.top - place.top}px)` }], timing);
    window.setTimeout(() => closeRef.current(), 150);
  };

  usePressOutside(true, (target) => target.closest("[data-hold-part]"), leave);

  useEffect(() => {
    bubble.style.visibility = "hidden";
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      leave();
    };
    // Swiped back to the list of chats.
    const onStep = () => closeRef.current();
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("popstate", onStep);
    screenRef.current?.focus({ preventScroll: true });
    return () => {
      bubble.style.visibility = "";
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("popstate", onStep);
    };
  }, []);

  useEffect(() => (rowRef.current ? scrollSideways(rowRef.current) : undefined), []);

  useLayoutEffect(() => {
    const settle = () => {
      const [screen, bar, menu] = [screenRef.current, barRef.current, menuRef.current];
      if (!screen || !bar || !menu) return;
      const edges = getComputedStyle(screen);
      // A keyboard can cover the lower part of the window.
      const view = window.visualViewport;
      const bottom = Math.min(screen.clientHeight, view ? view.height + view.offsetTop : Infinity) - parseFloat(edges.paddingBottom);
      const first = parseFloat(edges.paddingTop) + bar.offsetHeight + GAP;
      const menuHeight = Math.max(120, Math.min(menu.scrollHeight, bottom - first - LEAST - GAP));
      const room = Math.max(LEAST, bottom - menuHeight - GAP - first);
      const height = Math.min(from.height, room);
      const top = Math.max(first, Math.min(from.top, bottom - menuHeight - GAP - height));
      setPlace({ top, height, isCut: height < from.height - 1, menuHeight });
    };
    settle();
    window.visualViewport?.addEventListener("resize", settle);
    return () => window.visualViewport?.removeEventListener("resize", settle);
  }, [choosing, actions.length]);

  // Comes forward from its place in the chat.
  const isPlaced = place !== null;
  useLayoutEffect(() => {
    if (!place || calm()) return;
    const timing = { duration: MS, easing: EASE } as const;
    screenRef.current?.firstElementChild?.animate([{ opacity: 0 }, { opacity: 1 }], timing);
    copyRef.current?.animate([{ transform: `translateY(${from.top - place.top}px) scale(0.97)` }, { transform: "none" }], timing);
    barRef.current?.animate([{ opacity: 0, transform: "scale(0.6)" }, { opacity: 1, transform: "none" }], timing);
    menuRef.current?.animate([{ opacity: 0, transform: "scale(0.7)" }, { opacity: 1, transform: "none" }], timing);
  }, [isPlaced]);

  const side = mine ? { right: Math.max(GAP, window.innerWidth - from.right) } : { left: Math.max(GAP, from.left) };
  const origin = mine ? "right" : "left";
  const then = (action: () => void) => {
    onClose();
    action();
  };

  return createPortal(
    <div
      ref={screenRef}
      role="dialog"
      aria-modal="true"
      aria-label={t("Message actions")}
      tabIndex={-1}
      data-hold-menu
      className="fixed inset-0 z-[45] touch-none select-none overflow-hidden outline-none"
      style={{ background: "none", paddingTop: "max(10px, env(safe-area-inset-top))", paddingBottom: "max(12px, var(--phone-bottom, 0px))", visibility: place ? undefined : "hidden" }}
      onContextMenu={(event) => event.preventDefault()}
    >
      <div className="hold-menu-ground absolute inset-0" />

      <div
        ref={barRef}
        data-hold-part
        className="absolute flex max-w-[calc(100vw-16px)] items-center gap-0.5 rounded-full bg-white p-1.5 shadow-xl"
        style={{ ...side, top: (place?.top ?? 0) - GAP, translate: "0 -100%", transformOrigin: `bottom ${origin}` }}
      >
        <div ref={rowRef} className="emoji-row flex min-w-0 touch-pan-x items-center overflow-x-auto overscroll-x-contain">
          {emojis.map((emoji) => (
            <button
              key={emoji}
              type="button"
              aria-label={t("React with {emoji}", { emoji })}
              aria-pressed={emoji === ownEmoji}
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition active:scale-125 ${emoji === ownEmoji ? "bg-slate-200" : ""}`}
              onClick={() => then(() => (emoji === ownEmoji ? onRemoveReaction() : onReact(emoji)))}
            >
              {renderEmoji(emoji)}
            </button>
          ))}
        </div>
        <button
          type="button"
          aria-label={t("Choose your quick reactions")}
          aria-expanded={choosing}
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[22px] leading-none ${choosing ? "bg-slate-300 text-slate-800" : "bg-slate-100 text-slate-500"}`}
          onClick={() => setChoosing(!choosing)}
        >
          +
        </button>
      </div>

      <div
        ref={copyRef}
        data-hold-bubble
        className={`absolute ${place?.isCut ? "hold-menu-cut overflow-hidden" : ""}`}
        style={{ left: from.left, width: from.width, top: place?.top ?? 0, height: place?.height, transformOrigin: `center ${origin}` }}
      >
        <BubbleCopy of={bubble} />
      </div>

      <div
        ref={menuRef}
        data-hold-part
        className={`absolute touch-pan-y overflow-y-auto rounded-2xl bg-white shadow-xl ${choosing ? "w-[324px] max-w-[calc(100vw-16px)] p-3" : "w-[240px]"}`}
        style={{ ...side, top: place ? place.top + place.height + GAP : 0, maxHeight: place?.menuHeight, transformOrigin: `top ${origin}` }}
      >
        {choosing
          ? emojiChoice
          : actions.map(({ id, label, run }) => (
              <button
                key={id}
                type="button"
                className={`flex h-[46px] w-full items-center justify-between gap-4 border-t border-slate-100 px-4 text-left text-[16px] first:border-t-0 active:bg-slate-100 ${id === "delete" ? "text-rose-600" : "text-slate-800"}`}
                onClick={() => then(run)}
              >
                <span>{t(label)}</span>
                <ActionIcon id={id} />
              </button>
            ))}
      </div>
    </div>,
    bubble.closest(".elelany-lato") || document.body
  );
}
