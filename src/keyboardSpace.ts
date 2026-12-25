import { isPhoneApp, onPhoneLayout, onTouchScreen } from "./platform";

/** Where the phone's keyboard lies, so that the emoji picker can take exactly its place. */

/**
 * The keyboard makes the page shorter. In an iPhone's browsers it lies over the page instead, which keeps its height,
 * in all of them but Firefox. This is only a first guess: `measure` sees how it really is.
 */
let pageGetsShorter = isPhoneApp || /Android|FxiOS/.test(navigator.userAgent);

/** Two fingers can zoom in on the page. The browser then moves it by itself, and its heights say nothing here. */
const isZoomedIn = () => (window.visualViewport?.scale ?? 1) > 1.01;

/**
 * Where the keyboard lies over the page, the browser slides the whole page up, top bar included, until the message
 * box can be seen. On a phone the page stays in its place instead, and makes room by itself, below the message box.
 */
export const makesRoomForKeyboard = () => !pageGetsShorter && !isZoomedIn() && onTouchScreen() && onPhoneLayout();

const MESSAGE_BOX = ".composer-copy";
// Next to a real keyboard none ever comes up on the screen.
const LONGEST_WAIT = 2500;

const STORAGE_KEY = "elelany_keyboard_height_v1";
// Anything less is a browser's own bar sliding away.
const SMALLEST = 120;

let width = window.innerWidth;
let fullHeight = window.innerHeight;
let keyboardHeight = Number(window.localStorage.getItem(STORAGE_KEY)) || 0;
/** Runs while the keyboard may be on its way to the message box. */
let waiting = 0;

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

/** Until it has been seen: over the page it is higher, with a bar for "Done" on top. */
const expectedHeight = () => keyboardHeight || (pageGetsShorter ? Math.min(336, Math.round(fullHeight * 0.4)) : Math.round(fullHeight * 0.46));

/** The distance from the top of the page to the keyboard, also while it is away. */
export const keyboardTop = () => fullHeight - expectedHeight();

/** How much of the page the keyboard covers when it is up. */
export const keyboardCover = () => (pageGetsShorter || !onTouchScreen() ? 0 : expectedHeight());

function measure() {
  if (isZoomedIn()) return;
  const turned = window.innerWidth !== width;
  width = window.innerWidth;
  fullHeight = turned || !isTyping() ? window.innerHeight : Math.max(fullHeight, window.innerHeight);
  if (!isKeyboardUp()) {
    // It can go away and leave the cursor where it is.
    if (!waiting) fitRoom();
    return;
  }
  keyboardHeight = Math.round(fullHeight - visibleHeight());
  window.localStorage.setItem(STORAGE_KEY, String(keyboardHeight));
  // Safari 26 takes off from the height what the page has been slid up.
  if (!isPhoneApp) setPageGetsShorter(fullHeight - window.innerHeight - window.scrollY > SMALLEST);
  fitRoom();
}

function setPageGetsShorter(shorter: boolean) {
  pageGetsShorter = shorter;
  document.documentElement.toggleAttribute("data-makes-room", !shorter);
}

const isWriting = () => Boolean(document.activeElement?.matches(MESSAGE_BOX));

/** The room below the message box. It grows and shrinks as fast as the keyboard slides (index.css), or at once. */
function makeRoom(height: number, atOnce = false) {
  const root = document.documentElement;
  root.toggleAttribute("data-room-at-once", atOnce);
  root.style.setProperty("--keyboard-room", `${height}px`);
  if (atOnce) root.getBoundingClientRect();
}

/** Puts the cursor in the message box, and the keyboard comes. */
export function writeIn(box: HTMLElement) {
  const opensRoom = makesRoomForKeyboard() && !isWriting();
  // The first keyboard takes long to load. iOS 27 then goes by where the box stood when the cursor came, and slides
  // the page up if the keyboard covers that place. So the box stands above it for this moment, which nobody sees.
  if (opensRoom) makeRoom(expectedHeight(), true);
  box.focus({ preventScroll: makesRoomForKeyboard() });
  if (!opensRoom) return;
  makeRoom(0, true);
  makeRoom(expectedHeight());
}

/** The room gets its true height once the keyboard has come, and closes if none comes. */
function fitRoom() {
  if (!isWriting() || isZoomedIn()) return;
  const isNeeded = isKeyboardUp() && makesRoomForKeyboard();
  makeRoom(isNeeded ? keyboardHeight : 0);
  if (isNeeded && window.scrollY) window.scrollTo(0, 0);
}

if (!isPhoneApp && onTouchScreen()) {
  setPageGetsShorter(pageGetsShorter);
  let pulled = 0;

  // The cursor that a tap brings by itself would make the page slide.
  document.addEventListener(
    "mousedown",
    (event) => {
      const box = (event.target as Element).closest<HTMLElement>(MESSAGE_BOX);
      if (box && makesRoomForKeyboard()) writeIn(box);
    },
    true
  );
  document.addEventListener("focusin", () => {
    if (!isWriting() || !makesRoomForKeyboard()) return;
    makeRoom(expectedHeight());
    waiting = window.setTimeout(() => {
      waiting = 0;
      fitRoom();
    }, LONGEST_WAIT);
  });
  document.addEventListener("focusout", () => {
    window.clearTimeout(waiting);
    waiting = 0;
    makeRoom(0);
  });
  // A finger can still pull the page up.
  window.addEventListener("scroll", () => {
    window.clearTimeout(pulled);
    pulled = window.setTimeout(() => isKeyboardUp() && fitRoom(), 150);
  });
}

/** A field low in a form would stay behind the keyboard, because the page gets shorter without scrolling. */
function showField() {
  if (!pageGetsShorter) return;
  const field = document.activeElement;
  const form = field?.matches("input, textarea") ? field.closest(".overflow-y-auto") : null;
  if (!field || !form) return;
  const hidden = field.getBoundingClientRect().bottom + 16 - form.getBoundingClientRect().bottom;
  if (hidden > 0) form.scrollTop += hidden;
}

if (onTouchScreen()) {
  window.addEventListener("resize", showField);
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
  if (!onTouchScreen()) {
    then();
    return () => undefined;
  }

  const longest = window.setTimeout(finish, LONGEST_WAIT);
  let sliding = 0;
  function onResize() {
    window.clearTimeout(sliding);
    sliding = window.setTimeout(() => isKeyboardUp() && finish(), 120);
  }
  function stop() {
    window.clearTimeout(longest);
    window.clearTimeout(sliding);
    window.removeEventListener("resize", onResize);
    window.visualViewport?.removeEventListener("resize", onResize);
  }
  function finish() {
    stop();
    then();
  }
  window.addEventListener("resize", onResize);
  window.visualViewport?.addEventListener("resize", onResize);
  return stop;
}
