import { useRef, type PointerEvent as ReactPointerEvent } from "react";
import { onTouchScreen } from "./platform";
import { ignoreTap } from "./pressOutside";

const HOLD_MS = 420;
/** A finger never lies quite still. Further than this it scrolls. */
const STILL = 10;
const ENDS = ["pointerup", "pointercancel", "pointerdown", "scroll", "blur"];

/**
 * Calls `onHold` when a finger stays on the element. Lifting it afterwards does nothing more, so a photo or a link
 * under it does not open. A mouse has its right button instead.
 */
export function usePressAndHold(onHold: () => void) {
  const latest = useRef(onHold);
  latest.current = onHold;

  return {
    onPointerDown: (event: ReactPointerEvent) => {
      if (!event.isPrimary || event.button || (event.pointerType === "mouse" && !onTouchScreen())) return;
      const { clientX, clientY } = event;
      const pressed = event.nativeEvent;
      const stop = () => {
        window.clearTimeout(timer);
        window.removeEventListener("pointermove", onMove);
        for (const name of ENDS) window.removeEventListener(name, stop, true);
      };
      const onMove = (move: PointerEvent) => {
        if (Math.hypot(move.clientX - clientX, move.clientY - clientY) > STILL) stop();
      };
      const timer = window.setTimeout(() => {
        stop();
        ignoreTap(pressed);
        keepNextClick();
        navigator.vibrate?.(12);
        latest.current();
      }, HOLD_MS);
      window.addEventListener("pointermove", onMove);
      // The press itself has passed the window already when it arrives here.
      for (const name of ENDS) window.addEventListener(name, stop, true);
    },
  };
}

/** The click that some browsers still send when the finger is lifted. */
function keepNextClick() {
  const keep = (event: Event) => {
    event.preventDefault();
    event.stopPropagation();
  };
  const onUp = () => window.setTimeout(() => window.removeEventListener("click", keep, true), 60);
  window.addEventListener("click", keep, true);
  window.addEventListener("pointerup", onUp, { capture: true, once: true });
  window.addEventListener("pointercancel", onUp, { capture: true, once: true });
}
