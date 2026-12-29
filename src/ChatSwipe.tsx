import { useRef, useState, type MouseEvent, type PointerEvent, type ReactNode } from "react";
import { t } from "./language";
import { canMove } from "./messageMotion";
import { usePressOutside } from "./pressOutside";

/** The room of the button. */
const OPEN = 88;
/** Letting go beyond this part of the row does it at once. */
const FAR = 0.45;
/** Until the finger has moved this far, it may still be a tap. */
const SLOP = 8;
/** Pixels in a millisecond. A quick flick opens too. */
const QUICK = 0.4;

/**
 * A chat in the phone's list. A finger moves it to the right, and "Unread" comes out from below it, or "Read" for a
 * chat that is unread. Moved further, that happens on letting go. A mouse changes nothing here.
 */
export function ChatSwipe({ unread, onToggle, onStart, children }: { unread: boolean; onToggle: () => void; onStart: () => void; children: ReactNode }) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const rowRef = useRef<HTMLDivElement | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const [open, setOpen] = useState(false);
  // What the button says stays as it was until the row has covered it again.
  const [saysRead, setSaysRead] = useState(unread);
  const finger = useRef<{ id: number; x: number; y: number; from: number; at: number; moves: boolean; lastX: number; lastTime: number; speed: number } | null>(null);
  const lastMoved = useRef(-Infinity);

  const put = (at: number, glides: boolean) => {
    const [row, button] = [rowRef.current!, buttonRef.current!];
    const moves = glides && canMove();
    row.style.transition = moves ? "transform 0.26s cubic-bezier(0.32, 0.72, 0, 1)" : "none";
    row.style.transform = at ? `translateX(${at}px)` : "";
    // Else its color would shine through at the row's round corners. While the row glides, `onTransitionEnd` does it.
    if (at || !moves) button.style.visibility = at ? "visible" : "";
  };
  const isFar = (at: number) => at > rootRef.current!.offsetWidth * FAR;
  const rest = (opened: boolean) => {
    buttonRef.current!.removeAttribute("data-far");
    put(opened ? OPEN : 0, true);
    setOpen(opened);
  };
  const toggle = () => {
    onToggle();
    rest(false);
  };

  usePressOutside(open, (target) => rootRef.current?.contains(target), () => rest(false));

  const onPointerDown = (event: PointerEvent) => {
    if (event.pointerType === "mouse" || !event.isPrimary) return;
    const from = open ? OPEN : 0;
    finger.current = { id: event.pointerId, x: event.clientX, y: event.clientY, from, at: from, moves: false, lastX: event.clientX, lastTime: event.timeStamp, speed: 0 };
  };
  const onPointerMove = (event: PointerEvent) => {
    const now = finger.current;
    if (!now || event.pointerId !== now.id) return;
    const way = event.clientX - now.x;
    if (!now.moves) {
      const down = Math.abs(event.clientY - now.y);
      if (Math.max(Math.abs(way), down) < SLOP) return;
      // Up and down is for the list, and to the left there is nothing.
      if (down > Math.abs(way) || (way < 0 && !now.from)) return void (finger.current = null);
      now.moves = true;
      now.x += Math.sign(way) * SLOP;
      rootRef.current!.setPointerCapture(event.pointerId);
      if (!open) setSaysRead(unread);
      onStart();
    }
    const time = event.timeStamp - now.lastTime;
    if (time > 0) now.speed = (event.clientX - now.lastX) / time;
    now.lastX = event.clientX;
    now.lastTime = event.timeStamp;
    now.at = Math.max(0, now.from + event.clientX - now.x);
    put(now.at, false);
    buttonRef.current!.toggleAttribute("data-far", isFar(now.at));
  };
  const onPointerEnd = (event: PointerEvent) => {
    const now = finger.current;
    if (!now || event.pointerId !== now.id) return;
    finger.current = null;
    if (!now.moves) return;
    lastMoved.current = event.timeStamp;
    if (event.type === "pointercancel") return rest(false);
    if (isFar(now.at)) return toggle();
    const speed = event.timeStamp - now.lastTime < 60 ? now.speed : 0;
    rest(speed > QUICK || (speed > -QUICK && now.at > OPEN / 2));
  };
  // The finger that moved the row did not mean to open the chat, and a tap on a moved row puts it back.
  const onClickCapture = (event: MouseEvent) => {
    if (event.timeStamp - lastMoved.current > 400 && !open) return;
    event.preventDefault();
    event.stopPropagation();
    if (open) rest(false);
  };

  return (
    <div ref={rootRef} className="relative touch-pan-y" onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerEnd} onPointerCancel={onPointerEnd}>
      <button
        ref={buttonRef}
        type="button"
        className="chat-swipe-action absolute inset-px flex items-center rounded-2xl text-white"
        tabIndex={open ? 0 : -1}
        aria-hidden={!open}
        aria-label={saysRead ? t("Mark as read") : t("Mark as unread")}
        onClick={toggle}
      >
        <span className="flex flex-col items-center gap-1 px-1 text-center" style={{ width: OPEN }}>
          <svg viewBox="0 0 24 24" aria-hidden="true" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M20 11.5a7.6 7.6 0 0 1-.8 3.4 7.7 7.7 0 0 1-6.9 4.2 7.6 7.6 0 0 1-3.4-.8L4 19.9l1.6-4.9a7.6 7.6 0 0 1-.8-3.4 7.7 7.7 0 0 1 4.2-6.9 7.6 7.6 0 0 1 3.4-.8" />
            {saysRead ? <path d="m9.2 11.6 2.3 2.3 4.6-5" /> : <circle cx="18" cy="6" r="3.2" fill="currentColor" stroke="none" />}
          </svg>
          <span className="text-[12px] font-bold leading-[14px]">{saysRead ? t("Read") : t("Unread")}</span>
        </span>
      </button>
      <div
        ref={rowRef}
        className="relative"
        onClickCapture={onClickCapture}
        onTransitionEnd={(event) => {
          if (event.target === event.currentTarget && !event.currentTarget.style.transform) buttonRef.current!.style.visibility = "";
        }}
      >
        {children}
      </div>
    </div>
  );
}
