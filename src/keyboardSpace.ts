import { isPhoneApp, onTouchScreen } from "./platform";

/** Where the phone's keyboard lies, so that the emoji picker can take exactly its place. */

/** The keyboard makes the page shorter. Only in an iPhone's browser it lies over the page, which keeps its height. */
const pageGetsShorter = isPhoneApp || /Android/.test(navigator.userAgent);

const STORAGE_KEY = "elelany_keyboard_height_v1";
// Anything less is a browser's own bar sliding away.
const SMALLEST = 120;

let width = window.innerWidth;
let fullHeight = window.innerHeight;
let keyboardHeight = Number(window.localStorage.getItem(STORAGE_KEY)) || 0;

/** What the keyboard leaves of the page. */
function visibleHeight() {
  const view = window.visualViewport;
  return view ? view.height * view.scale : window.innerHeight;
}

/** The cursor is in a text field, so the keyboard is up or on its way. */
export function isTyping() {
  const focused = document.activeElement as HTMLElement | null;
  return Boolean(focused?.isContentEditable || focused?.matches("input, textarea"));
}

export const isKeyboardUp = () => fullHeight - visibleHeight() > SMALLEST;

const expectedHeight = () => keyboardHeight || Math.min(336, Math.round(fullHeight * 0.4));

/** The distance from the top of the page to the keyboard, also while it is away. */
export const keyboardTop = () => fullHeight - expectedHeight();

/** How much of the page the keyboard covers when it is up. */
export const keyboardCover = () => (pageGetsShorter || !onTouchScreen() ? 0 : expectedHeight());

function measure() {
  const turned = window.innerWidth !== width;
  width = window.innerWidth;
  fullHeight = turned || !isTyping() ? window.innerHeight : Math.max(fullHeight, window.innerHeight);
  if (!isKeyboardUp()) return;
  keyboardHeight = Math.round(fullHeight - visibleHeight());
  window.localStorage.setItem(STORAGE_KEY, String(keyboardHeight));
}

/** A field low in a form would stay behind the keyboard, because the page gets shorter without scrolling. */
function showField() {
  const field = document.activeElement;
  const form = field?.matches("input, textarea") ? field.closest(".overflow-y-auto") : null;
  if (!field || !form) return;
  const hidden = field.getBoundingClientRect().bottom + 16 - form.getBoundingClientRect().bottom;
  if (hidden > 0) form.scrollTop += hidden;
}

if (pageGetsShorter) window.addEventListener("resize", showField);

if (onTouchScreen()) {
  // The keyboard slides, so its height counts once it has come to rest.
  let sliding = 0;
  const onResize = () => {
    window.clearTimeout(sliding);
    sliding = window.setTimeout(measure, 150);
  };
  window.addEventListener("resize", onResize);
  window.visualViewport?.addEventListener("resize", onResize);
}

/** Calls `then` once the keyboard has come up. Returns what calls it off again. */
export function afterKeyboardCame(then: () => void) {
  if (!pageGetsShorter) {
    then();
    return () => undefined;
  }

  // Next to a real keyboard none ever comes up on the screen.
  const longest = window.setTimeout(finish, 2500);
  let sliding = 0;
  function onResize() {
    window.clearTimeout(sliding);
    sliding = window.setTimeout(() => isKeyboardUp() && finish(), 120);
  }
  function stop() {
    window.clearTimeout(longest);
    window.clearTimeout(sliding);
    window.removeEventListener("resize", onResize);
  }
  function finish() {
    stop();
    then();
  }
  window.addEventListener("resize", onResize);
  return stop;
}
