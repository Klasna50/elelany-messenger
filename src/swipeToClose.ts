import { useLayoutEffect, useRef, type PointerEvent, type RefObject } from "react";
import { canMove } from "./messageMotion";
import { onPhoneLayout } from "./platform";

/** Until the finger has moved this far, it may still be a tap. */
const SLOP = 8;
/** Letting go beyond this part of the width closes the page. */
const FAR = 0.35;
/** Pixels in a millisecond. A quick flick closes it too. */
const QUICK = 0.4;
const MS = 260;
const EASE = "cubic-bezier(0.32, 0.72, 0, 1)";

/**
 * A page on a phone that lies over the chat: it comes in from the right, and a finger moves it back there, wherever it
 * begins. `page` needs `touch-pan-y`. Answers with what listens to the finger and with how to leave.
 */
export function useSwipeToClose(page: RefObject<HTMLElement | null>, onClose: () => void) {
  const finger = useRef<{ id: number; x: number; y: number; at: number; moves: boolean; lastX: number; lastTime: number; speed: number } | null>(null);
  const isLeaving = useRef(false);

  useLayoutEffect(() => {
    if (onPhoneLayout() && canMove()) page.current?.animate([{ transform: "translateX(100%)" }, { transform: "none" }], { duration: MS, easing: EASE });
  }, []);

  const put = (at: number, glides: boolean) => {
    const element = page.current;
    if (!element) return;
    element.style.transition = glides && canMove() ? `transform ${MS}ms ${EASE}` : "none";
    element.style.transform = at ? `translateX(${at}px)` : "";
  };

  const leave = () => {
    if (isLeaving.current) return;
    isLeaving.current = true;
    if (!onPhoneLayout() || !canMove() || !page.current) return onClose();
    put(page.current.offsetWidth, true);
    window.setTimeout(onClose, MS);
  };

  const onPointerDown = (event: PointerEvent) => {
    if (!event.isPrimary || !onPhoneLayout() || isLeaving.current) return;
    finger.current = { id: event.pointerId, x: event.clientX, y: event.clientY, at: 0, moves: false, lastX: event.clientX, lastTime: event.timeStamp, speed: 0 };
  };
  const onPointerMove = (event: PointerEvent) => {
    const now = finger.current;
    if (!now || event.pointerId !== now.id) return;
    const way = event.clientX - now.x;
    if (!now.moves) {
      const down = Math.abs(event.clientY - now.y);
      if (Math.max(Math.abs(way), down) < SLOP) return;
      // Up and down is for the list on the page, and to the left there is nothing.
      if (down > Math.abs(way) || way < 0) return void (finger.current = null);
      now.moves = true;
      now.x += SLOP;
      page.current!.setPointerCapture(event.pointerId);
    }
    const time = event.timeStamp - now.lastTime;
    if (time > 0) now.speed = (event.clientX - now.lastX) / time;
    now.lastX = event.clientX;
    now.lastTime = event.timeStamp;
    now.at = Math.max(0, event.clientX - now.x);
    put(now.at, false);
  };
  const onPointerEnd = (event: PointerEvent) => {
    const now = finger.current;
    if (!now || event.pointerId !== now.id) return;
    finger.current = null;
    if (!now.moves) return;
    const speed = event.timeStamp - now.lastTime < 60 ? now.speed : 0;
    const closes = event.type !== "pointercancel" && (speed > QUICK || (speed > -QUICK && now.at > page.current!.offsetWidth * FAR));
    if (closes) leave();
    else put(0, true);
  };

  return { leave, finger: { onPointerDown, onPointerMove, onPointerUp: onPointerEnd, onPointerCancel: onPointerEnd } };
}
