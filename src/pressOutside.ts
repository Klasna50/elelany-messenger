import { useEffect, useRef } from "react";

/** The tap that closes a menu does nothing else: a chat or photo under the finger stays closed. */
export function ignoreTap(event: PointerEvent) {
  const target = event.target as Element;
  const onEnd = (end: Event) => {
    if (end.type === "touchend" && end.cancelable) end.preventDefault();
    target.removeEventListener("touchend", onEnd);
    target.removeEventListener("touchcancel", onEnd);
  };
  target.addEventListener("touchend", onEnd, { passive: false });
  target.addEventListener("touchcancel", onEnd);
}

/** How to leave the windows and menus that are open now, the newest last. */
const openNow: Array<() => void> = [];

/** For Android's back button. Says whether there was anything to leave. */
export function leaveNewest() {
  const leave = openNow[openNow.length - 1];
  leave?.();
  return Boolean(leave);
}

/**
 * Calls `leave` at the next press outside of what is open. It listens for the press
 * itself because an iPhone reports clicks only on buttons, links and the like.
 * With `alsoTaps`, a tap still opens whatever lies under the finger, and scrolling changes nothing.
 */
export function usePressOutside(active: boolean, isInside: (target: Element) => unknown, leave: () => void, { alsoTaps = false } = {}) {
  const latest = useRef({ isInside, leave });
  latest.current = { isInside, leave };

  useEffect(() => {
    if (!active) return;
    const leaveThis = () => latest.current.leave();
    if (!alsoTaps) openNow.push(leaveThis);
    let pressed: PointerEvent | undefined;

    const onPress = (event: PointerEvent) => {
      pressed = latest.current.isInside(event.target as Element) ? undefined : event;
      if (!pressed || alsoTaps) return;
      if (event.pointerType !== "mouse") ignoreTap(event);
      leaveThis();
    };
    const onRelease = (event: PointerEvent) => {
      if (!pressed || Math.hypot(event.clientX - pressed.clientX, event.clientY - pressed.clientY) > 10) return;
      // Only once the tap has done its work: until then its target must not move.
      window.setTimeout(leaveThis, 60);
    };

    document.addEventListener("pointerdown", onPress, true);
    if (alsoTaps) document.addEventListener("pointerup", onRelease, true);
    return () => {
      if (!alsoTaps) openNow.splice(openNow.indexOf(leaveThis), 1);
      document.removeEventListener("pointerdown", onPress, true);
      document.removeEventListener("pointerup", onRelease, true);
    };
  }, [active, alsoTaps]);
}
