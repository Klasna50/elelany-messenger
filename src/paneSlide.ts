import { useLayoutEffect, useRef, useState } from "react";
import { canMove } from "./messageMotion";

/**
 * On a phone the list of chats and the open chat take turns. A chat comes in from the right over the list, which gives
 * way a little to the left, and goes out the same way, as in WhatsApp.
 *
 * Meanwhile both are drawn: the chat keeps its usual place, and the list lies behind it (`max-md:!absolute` in App.tsx).
 * So nothing in the chat is measured or scrolled anew when it has arrived. Only transforms and opacity change, which a
 * phone draws by itself, however busy the app is with the messages.
 */

const MS = 340;
const EASING = "cubic-bezier(0.32, 0.72, 0, 1)";
/** How far the list gives way, as a part of its width. */
const ASIDE = 0.28;

export type Pane = "list" | "chat";

export function usePaneSlide() {
  const listRef = useRef<HTMLElement | null>(null);
  const chatRef = useRef<HTMLElement | null>(null);
  const [slide, setSlide] = useState<{ to: Pane; from: number } | null>(null);

  useLayoutEffect(() => {
    const [list, chat] = [listRef.current, chatRef.current];
    if (!slide || !list || !chat) return;
    // 1: the chat is out of sight on the right, 0: it covers the list.
    const goal = slide.to === "chat" ? 0 : 1;
    const timing: KeyframeAnimationOptions = { duration: MS, easing: EASING, fill: "both" };
    const moves = [
      chat.animate([slide.from, goal].map((away) => ({ transform: `translateX(${away * 100}%)` })), timing),
      list.animate([slide.from, goal].map((away) => ({ transform: `translateX(${(away - 1) * ASIDE * 100}%)`, opacity: 0.7 + 0.3 * away })), timing),
    ];
    const end = () => setSlide(null);
    moves[0].onfinish = end;
    // In case the page goes out of sight on the way.
    const timer = window.setTimeout(end, MS * 4);
    return () => {
      window.clearTimeout(timer);
      // Together with the new layout, or the chat would be back for a moment.
      moves.forEach((move) => move.cancel());
    };
  }, [slide]);

  return {
    listRef,
    chatRef,
    sliding: slide !== null,
    slideTo: (to: Pane) => {
      const chat = chatRef.current;
      if (!canMove()) return setSlide(null);
      // Turned back on its way, it goes on from where it is.
      const from = slide && chat ? new DOMMatrix(getComputedStyle(chat).transform).m41 / chat.offsetWidth : to === "chat" ? 1 : 0;
      setSlide({ to, from });
    },
    stopSlide: () => setSlide(null),
  };
}
