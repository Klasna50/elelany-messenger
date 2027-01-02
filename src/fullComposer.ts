import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import { flushSync } from "react-dom";
import { canMove } from "./messageMotion";

/** An open message box is a step in the browser history, so that the way back closes it and not the chat. */
export const COMPOSER_STEP = "elelanyComposer";

const MS = 280;
const EASING = "cubic-bezier(0.32, 0.72, 0, 1)";
/** The message box in the chat grows with its text from here to there, and then scrolls (App.tsx). */
const LOWEST = 46;
const HIGHEST = 136;

/**
 * A phone's message box that takes the whole screen for long texts. It lies over the chat then: a negative margin as
 * high as what it covers leaves the chat behind it exactly as it was, so nothing there has to move, neither now nor
 * when it closes.
 */
export function useFullComposer(shellRef: RefObject<HTMLElement | null>) {
  const [full, setFull] = useState(false);
  const low = useRef({ height: 0, top: 0 });
  const closing = useRef(false);

  useLayoutEffect(() => {
    const shell = shellRef.current;
    const main = shell?.parentElement;
    if (!full || !shell || !main) return;
    const fit = () => fillScreen(shell, low.current.height);
    // The keyboard and the emoji picker come and go below it.
    const sizes = new ResizeObserver(fit);
    sizes.observe(main);
    const below = main.querySelector(".phone-picker");
    if (below) sizes.observe(below);
    slide(shell, low.current.top, low.current.height, false);
    return () => {
      sizes.disconnect();
      shell.style.height = "";
      shell.style.marginTop = "";
    };
  }, [full, shellRef]);

  const open = () => {
    const shell = shellRef.current;
    if (!shell || full) return;
    low.current = { height: shell.offsetHeight, top: surfaceOf(shell).getBoundingClientRect().top };
    // First of all, or the chat would be too high for its place for an instant, and the browser would move it.
    fillScreen(shell, low.current.height);
    window.history.pushState({ ...window.history.state, [COMPOSER_STEP]: true }, "");
    flushSync(() => setFull(true));
  };

  /** `gently`, or at once: what was sent flies off by itself. */
  const close = (gently = true) => {
    if (!full || closing.current) return;
    const done = () => {
      closing.current = false;
      flushSync(() => setFull(false));
      // The end of a long text, where most people go on writing.
      const editor = shellRef.current?.querySelector<HTMLElement>(".composer-copy");
      if (editor) editor.scrollTop = editor.scrollHeight;
      if (window.history.state?.[COMPOSER_STEP]) window.history.back();
    };
    const shell = shellRef.current;
    if (!gently || !shell || !canMove()) return done();
    closing.current = true;
    // Its text may have got longer or shorter meanwhile.
    const surface = surfaceOf(shell);
    const editor = surface.querySelector<HTMLElement>(".composer-copy")!;
    const line = parseFloat(getComputedStyle(editor).lineHeight);
    const written = document.createRange();
    written.selectNodeContents(editor);
    const text = Math.max(LOWEST, Math.min(HIGHEST, Math.ceil(written.getBoundingClientRect().height / line) * line + 16)) + 2;
    const from = surface.getBoundingClientRect();
    const height = shell.offsetHeight - from.height + text - (parseFloat(getComputedStyle(shell).paddingTop) - LOW_PADDING);
    // The chat makes way for a longer text while it is still covered.
    low.current.height = height;
    fillScreen(shell, height);
    const moves = slide(shell, from.bottom - text, height, true);
    let isDone = false;
    const end = () => {
      if (isDone) return;
      isDone = true;
      done();
      moves.forEach((move) => move.cancel());
    };
    moves[0].onfinish = end;
    window.setTimeout(end, MS * 2);
  };

  return { full, open, close, /** The step back in the history has been made already. */ left: () => full && close() };
}

/** `max-md:pt-2` of the message box. */
const LOW_PADDING = 8;
const surfaceOf = (shell: HTMLElement) => shell.querySelector<HTMLElement>(".composer-surface")!;

/** As high as what the keyboard and the emoji picker leave. Of that only `low` counts for the chat. */
function fillScreen(shell: HTMLElement, low: number) {
  const main = shell.parentElement!;
  const height = main.clientHeight - (main.querySelector<HTMLElement>(".phone-picker")?.offsetHeight ?? 0);
  if (height <= low) return;
  shell.style.height = `${height}px`;
  shell.style.marginTop = `${low - height}px`;
}

/** Between its place in the chat, with the box's upper edge at `top` and `height` in all, and the whole screen. */
function slide(shell: HTMLElement, top: number, height: number, back: boolean) {
  if (!canMove()) return [];
  const surface = surfaceOf(shell);
  const way = top - surface.getBoundingClientRect().top;
  const timing: KeyframeAnimationOptions = { duration: MS, easing: EASING, fill: "forwards" };
  const move = (element: HTMLElement, inChat: Keyframe, high: Keyframe) => element.animate(back ? [high, inChat] : [inChat, high], back ? timing : { ...timing, fill: "none" });
  // An iPhone draws the cursor itself, and it does not come along.
  const editor = surface.querySelector<HTMLElement>(".composer-copy")!;
  editor.style.caretColor = "transparent";
  window.setTimeout(() => (editor.style.caretColor = ""), MS);
  return [
    move(surface, { transform: `translateY(${way}px)` }, { transform: "none" }),
    move(shell, { clipPath: `inset(${shell.offsetHeight - height}px 0 0 0)` }, { clipPath: "inset(0px 0 0 0)" }),
  ];
}
