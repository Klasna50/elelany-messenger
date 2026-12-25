/**
 * How messages arrive in a phone's chat, after Apple's Messages: the chat glides up to make room, and what
 * was written leaves the message box and becomes its bubble on the way. Only transforms and opacity change,
 * because a phone draws those by itself, however busy the app is.
 */

const MS = 480;
/** The curve of an iPhone's own keyboard: off at once, and a long, soft end. */
const GENTLE = "cubic-bezier(0.38, 0.7, 0.125, 1)";

const lessMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
/** Without `clip`, whatever glides in from below would make the list longer for a moment. */
const canMove = () => !lessMotion.matches && CSS.supports("overflow", "clip");

const gliding = new WeakMap<Element, Animation>();
const flying = new Set<() => void>();
let clipping = 0;

/** The next message may come while everything still glides for the last one. */
const stillToGo = (element: HTMLElement) =>
  gliding.get(element)?.playState === "running" ? new DOMMatrix(getComputedStyle(element).transform).m42 : 0;

/** Lets an element arrive at its place from `way` pixels below. */
function glide(element: HTMLElement, way: number) {
  gliding.get(element)?.cancel();
  gliding.set(element, element.animate([{ transform: `translateY(${way}px)`, easing: GENTLE }, { transform: "none" }], MS));
}

/** What has moved in view glides to its new place, and the newest message comes in from below. */
function makeRoom(list: HTMLElement, moved: Map<HTMLElement, number>, newest?: HTMLElement | null) {
  const inView = [...moved].flatMap(([row, by]): [HTMLElement, number][] => {
    // Coming from far up, only the last bit of the way is shown.
    const way = (newest && by > list.clientHeight ? newest.offsetHeight + 40 : by) + stillToGo(row);
    // Nothing has to make room in a chat that does not fill the screen yet.
    if (row === newest) return [[row, way || 48]];
    return Math.abs(way) >= 1 && row.offsetTop + row.offsetHeight + Math.max(way, 0) > list.scrollTop - 40 ? [[row, way]] : [];
  });
  const content = inView[0]?.[0].parentElement;
  if (!content) return;

  content.style.overflowY = "clip";
  window.clearTimeout(clipping);
  clipping = window.setTimeout(() => (content.style.overflowY = ""), MS + 50);
  inView.forEach(([row, way]) => glide(row, way));
  return newest?.animate([{ opacity: 0 }, { opacity: 1 }], MS / 2);
}

/** Where the text stands in the message box. To be asked before the box is emptied. */
export function takeOff(editor: HTMLElement) {
  const box = editor.getBoundingClientRect();
  const style = getComputedStyle(editor);
  const text = { x: box.left + parseFloat(style.paddingLeft), y: box.bottom - parseFloat(style.paddingBottom) };
  const picture = editor.querySelector("img")?.getBoundingClientRect();
  // An emoji from the phone's own keyboard is a letter among others.
  const letter = parseFloat(style.fontSize) * 1.15;
  const emoji = picture?.height
    ? { x: picture.left, y: picture.bottom, size: picture.height }
    : { x: text.x, y: text.y - (parseFloat(style.lineHeight) - letter) / 2, size: letter };
  return { editor, height: box.height, text, emoji };
}

/** The way of one message from the message box to its place. The list hides what lies outside of it, so a copy goes. */
function flight(start: ReturnType<typeof takeOff>, list: HTMLElement, message: HTMLElement) {
  const copy = message.querySelector<HTMLElement>(".message-copy");
  const bubble = copy?.parentElement;
  if (!copy || !bubble) return undefined;

  const goal = bubble.getBoundingClientRect();
  const words = copy.getBoundingClientRect();
  const hasBubble = bubble.classList.contains("mine-message-bubble");
  // Without a bubble there are only emojis. They grow on the way.
  const emoji = hasBubble ? undefined : copy.querySelector("img")?.getBoundingClientRect();
  const size = emoji?.height ? start.emoji.size / emoji.height : 1;
  // One and the same point here and there: the bottom left of the text, or of the first emoji.
  const from = emoji?.height ? start.emoji : start.text;
  const to = emoji?.height ? emoji : words;
  const x = from.x - goal.left - size * (to.left - goal.left);
  const y = from.y - goal.top - size * (to.bottom - goal.top);

  const ghost = document.createElement("div");
  const riser = document.createElement("div");
  ghost.append(riser);
  ghost.ariaHidden = "true";
  ghost.style.cssText = `position:fixed;z-index:40;pointer-events:none;background:none!important;left:${goal.left}px;top:${goal.top}px;width:${goal.width}px;height:${goal.height}px`;
  riser.style.cssText = "height:100%;transform-origin:0 0";
  const layer = (withText: boolean, style = "") => {
    const part = bubble.cloneNode(withText) as HTMLElement;
    part.style.cssText = `position:absolute;inset:0;margin:0;max-width:none;box-sizing:border-box;${style}`;
    riser.append(part);
    return part;
  };
  const paint = hasBubble ? layer(false) : null;
  layer(true, "background:none!important;border-color:transparent!important;box-shadow:none!important");

  return (fadeIn?: Animation) => {
    (message.closest(".elelany-lato") || document.body).append(ghost);
    // Sideways a little sooner than up, which bends the way.
    ghost.animate([{ transform: `translateX(${x}px)`, easing: "cubic-bezier(0.25, 0.9, 0.3, 1)" }, { transform: "none" }], MS);
    riser.animate([{ transform: `translateY(${y}px) scale(${size})`, easing: GENTLE }, { transform: "none" }], MS);
    paint?.animate([{ opacity: 0, transform: `scaleY(${Math.min(1, start.height / goal.height)})`, easing: "ease-out" }, { opacity: 1, transform: "none" }], MS / 2);
    const hidden = bubble.animate([{ opacity: 0 }, { opacity: 0 }], MS);
    // "Type a message" comes back once the text has left.
    start.editor.animate([{ opacity: 0 }, { opacity: 0, offset: 0.25 }, { opacity: 1 }], { duration: MS, pseudoElement: "::before" });

    const height = list.clientHeight;
    const room = new ResizeObserver(() => list.clientHeight !== height && land());
    const land = () => {
      flying.delete(land);
      room.disconnect();
      list.removeEventListener("touchmove", land);
      hidden.cancel();
      fadeIn?.finish();
      ghost.remove();
    };
    flying.add(land);
    // At once when its place changes otherwise.
    room.observe(list);
    list.addEventListener("touchmove", land, { passive: true });
    hidden.onfinish = land;
  };
}

/**
 * Call it when something in the chat has just changed places, before anything is drawn. `newest` is a message that
 * was not there before, and `start` is where it was written.
 */
export function rearrange(list: HTMLElement, moved: Map<HTMLElement, number>, newest?: HTMLElement | null, start?: ReturnType<typeof takeOff>) {
  if (!canMove()) return;
  // One that is still on its way has all but arrived.
  flying.forEach((land) => land());
  const setOut = newest && start && flight(start, list, newest);
  const fadeIn = makeRoom(list, moved, newest);
  setOut?.(fadeIn);
}
