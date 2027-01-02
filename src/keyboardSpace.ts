import { t } from "./language";
import { isAndroidApp, isPhoneApp, onPhoneLayout, onTouchScreen } from "./platform";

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

/** Since iOS 27 the page slides up for the cursor in any case (`openKeyboard`). `overflow-anchor` came with it. */
const slidesForCursor = CSS.supports("overflow-anchor", "none");

const MESSAGE_BOX = ".composer-copy";
const FIELD_AT_THE_TOP = "field-at-the-top";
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

/** Until it has been seen, a guess. Over the page it is higher, with a bar for "Done" on top. */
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

const isWriting = () => Boolean(document.activeElement?.matches(`${MESSAGE_BOX}, .${FIELD_AT_THE_TOP}`));

/** The room below the message box. It grows and shrinks as fast as the keyboard slides (index.css). */
function makeRoom(height: number) {
  document.documentElement.style.setProperty("--keyboard-room", `${height}px`);
}

/** The room gets its true height once the keyboard has come, and closes if none comes. */
function fitRoom() {
  if (!isWriting() || isZoomedIn()) return;
  const isNeeded = isKeyboardUp() && makesRoomForKeyboard();
  makeRoom(isNeeded ? keyboardHeight : 0);
  if (isNeeded && window.scrollY) window.scrollTo(0, 0);
}

/** Where a finger puts the cursor on an iPhone: not into a word but behind it, or before it from its first letter. */
function placeOfTap({ clientX, clientY }: MouseEvent) {
  const place = document.caretRangeFromPoint(clientX, clientY);
  if (!(place?.startContainer instanceof Text)) return place;
  const { data } = place.startContainer;
  const at = place.startOffset;
  const start = data.slice(0, at).search(/\S*$/);
  const end = at + data.slice(at).search(/\s|$/);
  place.setStart(place.startContainer, at === end || at - start > 1 ? end : start);
  return place;
}

if (!isPhoneApp && onTouchScreen()) {
  setPageGetsShorter(pageGetsShorter);
  let pulled = 0;

  // The cursor that a tap brings by itself would make the page slide.
  document.addEventListener(
    "mousedown",
    (event) => {
      const target = event.target as Element;
      // By the second tap of a double tap the message box has gone up. What lands in the room below keeps the cursor.
      if (target.matches(".phone-picker") && isWriting()) return event.preventDefault();

      const box = target.closest<HTMLElement>(MESSAGE_BOX);
      if (!box || box === document.activeElement || !makesRoomForKeyboard()) return;
      if (!slidesForCursor) return box.focus({ preventScroll: true });

      event.preventDefault();
      const place = placeOfTap(event);
      openKeyboard(() => {
        box.focus({ preventScroll: true });
        if (place && box.contains(place.startContainer)) window.getSelection()?.collapse(place.startContainer, place.startOffset);
      });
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

/**
 * An iPhone tells the app at once how much of the page the keyboard takes or leaves, but `100dvh` follows a quarter of
 * a second later. Until then the page was too high for the keyboard and slid up, top bar included, or too low without
 * it, over bare ground. So for that time the page asks the window for its height.
 */
const heightComesLate = isPhoneApp && !isAndroidApp;
const LATE_MS = 1500;
let late = 0;
/** The keyboard goes, and the page has its full height already. */
let isLeaving = false;
/** The room for the phone's home bar. The window names none while the keyboard is up, and again only after it has gone. */
let homeBar = "";

function takeHeight(height: number) {
  const root = document.documentElement;
  root.style.setProperty("--screen-height", `${height}px`);
  if (isLeaving && homeBar) root.style.setProperty("--phone-bottom", homeBar);
  else root.style.removeProperty("--phone-bottom");
  window.clearTimeout(late);
  late = window.setTimeout(() => {
    isLeaving = false;
    root.style.removeProperty("--screen-height");
    root.style.removeProperty("--phone-bottom");
    root.removeAttribute("data-makes-room");
  }, LATE_MS);
}

function followWindow() {
  // While the keyboard goes, the window can still name the height that it had with it, and not call again.
  if (isZoomedIn() || (isLeaving && window.innerHeight < fullHeight)) return;
  takeHeight(window.innerHeight);
}

/** The keyboard uncovers what lies behind it. So that this is drawn by then, the page takes its full height before. */
function growBehindKeyboard(field: Element | null) {
  if (!heightComesLate || !isKeyboardUp()) return false;
  // Asked for first, because the answer lays out the page: with only half of what follows, the chat is too high for
  // its scroll position, and an iPhone moves that at once.
  const covered = fullHeight - visibleHeight();
  isLeaving = true;
  takeHeight(fullHeight);
  // Whoever was writing in the message box sees it stay where it is for now.
  makeRoom(field?.matches(MESSAGE_BOX) ? covered : 0);
  return true;
}

if (heightComesLate) {
  window.addEventListener("resize", followWindow);
  window.visualViewport?.addEventListener("resize", followWindow);
  document.addEventListener("focusout", ({ target, relatedTarget }) => {
    // The cursor goes on to another field, or stays while the app goes out of sight.
    if ((relatedTarget as Element | null)?.matches("input, textarea, [contenteditable]") || isTyping()) return;
    if (!growBehindKeyboard(target as Element)) return;
    void document.body.offsetHeight;
    // The message box goes down with the keyboard (index.css).
    document.documentElement.setAttribute("data-makes-room", "");
    makeRoom(0);
  });
  document.addEventListener("focusin", () => {
    if (!isTyping()) return;
    const root = document.documentElement;
    isLeaving = false;
    root.removeAttribute("data-makes-room");
    makeRoom(0);
    takeHeight(window.innerHeight);
    const bar = getComputedStyle(root).getPropertyValue("--phone-bottom");
    if (parseFloat(bar)) homeBar = bar;
  });
}

/**
 * Puts the keyboard away. On an iPhone it waits until what lies behind it has been drawn. `then` is for what takes the
 * field out of sight: while the cursor is still in it, an iPhone slides the whole page after it.
 */
export function closeKeyboard(then?: () => void) {
  const field = document.activeElement as HTMLElement | null;
  const goes = () => {
    if (document.activeElement === field) field?.blur();
    then?.();
  };
  if (growBehindKeyboard(field)) window.requestAnimationFrame(() => window.requestAnimationFrame(goes));
  else goes();
}

/** What puts the cursor into the message box. A second tap on the way there replaces the first. */
let focusBox = () => {};

/**
 * Opens the keyboard for the message box: `focus` puts the cursor there.
 *
 * Since iOS 27 a field that gets the cursor is brought to the middle of what the keyboard leaves of the page: the
 * whole page slides up for it, in spite of `preventScroll`. A field at the top does not need that, and nothing moves
 * once the keyboard is up. So the keyboard comes for an unseen field up there, and `focus` follows when it is there.
 */
export function openKeyboard(focus: () => void) {
  focusBox = focus;
  if (document.activeElement?.matches(`.${FIELD_AT_THE_TOP}`)) return;
  if (!slidesForCursor || !makesRoomForKeyboard() || isKeyboardUp() || document.activeElement?.matches(MESSAGE_BOX)) return focus();

  const field = document.createElement("div");
  field.className = FIELD_AT_THE_TOP;
  field.contentEditable = "true";
  field.ariaLabel = t("Message");
  document.body.append(field);
  field.focus({ preventScroll: true });

  const moveOn = () => {
    const typed = field.textContent;
    keyboardIsThere = true;
    focusBox();
    keyboardIsThere = false;
    if (document.activeElement === field) field.blur();
    else if (typed) document.execCommand("insertText", false, typed);
  };
  // Safari looks for the cursor while the keyboard is still sliding.
  const stop = afterKeyboardCame(moveOn, 300);
  // With a real keyboard the first letter is all that comes.
  field.addEventListener("input", moveOn);
  field.addEventListener("focusout", () => {
    stop();
    field.remove();
  });
}

/**
 * A field low in a form would stay behind the keyboard, because the form gets shorter without scrolling. On an iPhone
 * that happens only after the page's `resize`, when `100dvh` follows. So this watches the form itself.
 */
const showField = new ResizeObserver(([{ target: form }]) => {
  const field = document.activeElement;
  if (!field || !form.contains(field)) return;
  const hidden = field.getBoundingClientRect().bottom + 16 - form.getBoundingClientRect().bottom;
  if (hidden > 0) form.scrollTop += hidden;
});

if (onTouchScreen()) {
  document.addEventListener("focusin", ({ target }) => {
    const form = (target as Element).matches("input, textarea") && (target as Element).closest(".overflow-y-auto");
    if (form && pageGetsShorter) showField.observe(form);
  });
  document.addEventListener("focusout", () => showField.disconnect());
  // The keyboard slides, so its height counts once it has come to rest.
  let sliding = 0;
  const onResize = () => {
    window.clearTimeout(sliding);
    sliding = window.setTimeout(measure, 150);
  };
  window.addEventListener("resize", onResize);
  window.visualViewport?.addEventListener("resize", onResize);
}

// Going on to a field with a lower keyboard, such as the one for email addresses, an iPhone leaves the app's page
// standing that much below the top. No finger can pull it there, so it goes back at once.
// The same if it follows the cursor out of sight while a chat is left.
if (isPhoneApp) window.addEventListener("scroll", () => (window.scrollY < 0 || (isLeaving && window.scrollY > 0)) && window.scrollTo(0, 0));

let keyboardIsThere = false;

/** Calls `then` once the keyboard has come up and is at rest. Returns what calls it off again. */
export function afterKeyboardCame(then: () => void, rest = 120) {
  if (!onTouchScreen() || keyboardIsThere) {
    then();
    return () => undefined;
  }

  const longest = window.setTimeout(finish, LONGEST_WAIT);
  let sliding = 0;
  function onResize() {
    window.clearTimeout(sliding);
    sliding = window.setTimeout(() => isKeyboardUp() && finish(), rest);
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
