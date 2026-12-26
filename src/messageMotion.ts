/**
 * How messages arrive in a chat, after Apple's Messages: what was written leaves the message box and
 * becomes its bubble on the way, while the chat scrolls up to make room for it (`followNewest`).
 *
 * Only transforms and opacity change here, because a phone draws those by itself, however busy the app is.
 * But never use them to make up for a new scroll position: an iPhone shows that one a few pictures later than
 * everything else, so the whole chat would jump down first. A computer does not, see `slideUp`.
 */

const MS = 450;
/** Drawing a new message takes the phone a moment, and nobody would see the start of what moves meanwhile. */
const SET_OUT_MS = 40;
/** A little behind the iPhone's own scrolling, or what flies would run over the message before. */
const GENTLE = "cubic-bezier(0.35, 0.1, 0.2, 1)";

/**
 * On a computer's wide screen the text can stand far away from its bubble, and would dash across the whole chat.
 * There it comes out of the message box a little `ASIDE` of its place instead. No phone is as wide as `FAR`.
 */
const FAR = 320;
const ASIDE = 96;

const lessMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
export const canMove = () => !lessMotion.matches;

const flying = new Set<() => void>();
/** The reader scrolls the list by themselves. */
const READER = ["touchmove", "wheel"];

/** What comes in does not pop up. It rises too as long as the chat does not fill the screen, and so does not scroll. */
export function appear(list: HTMLElement, message: Element) {
  if (!canMove()) return;
  const room = list.getBoundingClientRect().bottom - message.getBoundingClientRect().bottom;
  message.animate([{ opacity: 0 }, { opacity: 1 }], MS / 2);
  message.animate([{ transform: `translateY(${Math.min(48, Math.max(0, room))}px)`, easing: GENTLE }, { transform: "none" }], MS);
}

const sliding = new WeakMap<HTMLElement, Animation>();
/** How much of `slideUp` is still to come. */
const stillToSlide = (content: HTMLElement) => new DOMMatrix(getComputedStyle(content).transform).m42;

/**
 * On a computer the browser's own smooth scroll is over in half the time that a sent message travels, so the two
 * came apart. There the list has already jumped `way` pixels to its end, and its content slides after it in step
 * with the message. Resolves once it is there.
 */
export function slideUp(content: HTMLElement, way: number) {
  const from = way + stillToSlide(content);
  sliding.get(content)?.cancel();
  const slide = content.animate([{ transform: `translateY(${from}px)`, easing: GENTLE }, { transform: "none" }], {
    duration: MS,
    delay: SET_OUT_MS,
    fill: "backwards",
  });
  sliding.set(content, slide);
  return slide.finished.then(
    () => undefined,
    () => undefined
  );
}

/** Where the text stands in the message box. To be asked before the box is emptied. */
export function takeOff(editor: HTMLElement) {
  const box = editor.getBoundingClientRect();
  const style = getComputedStyle(editor);
  // A computer's box is higher than what stands in it.
  const written = document.createRange();
  written.selectNodeContents(editor);
  const last = Array.from(written.getClientRects()).pop();
  const lastLine = last ? last.bottom + Math.max(0, parseFloat(style.lineHeight) - last.height) / 2 : box.bottom;
  const text = { x: box.left + parseFloat(style.paddingLeft), y: Math.min(lastLine, box.bottom - parseFloat(style.paddingBottom)) };
  const picture = editor.querySelector("img")?.getBoundingClientRect();
  // An emoji from the phone's own keyboard is a letter among others.
  const letter = parseFloat(style.fontSize) * 1.15;
  const emoji = picture?.height
    ? { x: picture.left, y: picture.bottom, size: picture.height }
    : { x: text.x, y: text.y - (parseFloat(style.lineHeight) - letter) / 2, size: letter };
  return { editor, height: box.height, text, emoji };
}

/**
 * Lets a new message travel from the message box to its place. The list hides whatever lies outside of it, so a
 * copy goes, and makes way for the real one once the list is `there` too.
 */
export function fly(start: ReturnType<typeof takeOff>, list: HTMLElement, message: HTMLElement, there: Promise<void>) {
  const copy = message.querySelector<HTMLElement>(".message-copy");
  const bubble = copy?.parentElement;
  const content = message.parentElement;
  if (!canMove() || !copy || !bubble || !content) return;
  // One that is still on its way has all but arrived.
  flying.forEach((land) => land());

  // The list still has to scroll, or its content to slide, up by this much.
  const slide = stillToSlide(content);
  const below = slide || Math.max(0, list.scrollHeight - list.clientHeight - list.scrollTop);
  const top = list.getBoundingClientRect().top;
  const goal = bubble.getBoundingClientRect();
  const words = copy.getBoundingClientRect();
  const hasBubble = bubble.classList.contains("mine-message-bubble");
  // Without a bubble there are only emojis. They grow on the way.
  const emoji = hasBubble ? undefined : copy.querySelector("img")?.getBoundingClientRect();
  const size = emoji?.height ? start.emoji.size / emoji.height : 1;
  // One and the same point here and there: the bottom left of the text, or of the first emoji.
  const from = emoji?.height ? start.emoji : start.text;
  const to = emoji?.height ? emoji : words;
  const way = from.x - goal.left - size * (to.left - goal.left);
  const isFar = way < -FAR;
  const x = isFar ? -ASIDE : way;
  const y = from.y - (goal.top - below) - size * (to.bottom - goal.top);

  // Everything below the name of the chat, which a long message must not cover.
  const sky = document.createElement("div");
  const ghost = document.createElement("div");
  const riser = document.createElement("div");
  sky.append(ghost);
  ghost.append(riser);
  sky.ariaHidden = "true";
  sky.style.cssText = `position:fixed;inset:${top}px 0 0;overflow:hidden;z-index:40;pointer-events:none;background:none!important`;
  ghost.style.cssText = `position:absolute;left:${goal.left}px;top:${goal.top - below - top}px;width:${goal.width}px;height:${goal.height}px`;
  riser.style.cssText = "height:100%;transform-origin:0 0";
  // Else a photo is white until it has been decoded once more.
  bubble.querySelectorAll("img").forEach((image) => (image.decoding = "sync"));
  const layer = (withText: boolean, style = "") => {
    const part = bubble.cloneNode(withText) as HTMLElement;
    part.style.cssText = `position:absolute;inset:0;margin:0;max-width:none;box-sizing:border-box;${style}`;
    riser.append(part);
    return part;
  };
  const paint = hasBubble ? layer(false) : null;
  layer(true, "background:none!important;border-color:transparent!important;box-shadow:none!important");
  (message.closest(".elelany-lato") || document.body).append(sky);

  const timing: KeyframeAnimationOptions = { duration: MS, delay: SET_OUT_MS, fill: "backwards" };
  // Sideways a little sooner than up, which bends the way.
  ghost.animate([{ transform: `translateX(${x}px)`, easing: "cubic-bezier(0.3, 0.3, 0.2, 1)" }, { transform: "none" }], timing);
  if (isFar) ghost.animate([{ opacity: 0 }, { opacity: 1 }], { ...timing, duration: MS / 3 });
  const rise = riser.animate([{ transform: `translateY(${y}px) scale(${size})`, easing: GENTLE }, { transform: "none" }], timing);
  paint?.animate([{ opacity: 0, transform: `scaleY(${Math.min(1, start.height / goal.height)})`, easing: "ease-out" }, { opacity: 1, transform: "none" }], { ...timing, duration: MS / 2 });
  // "Type a message" comes back once the text has left.
  start.editor.animate([{ opacity: 0 }, { opacity: 0, offset: 0.25 }, { opacity: 1 }], { ...timing, pseudoElement: "::before" });
  const rest = message.animate([{ opacity: 0 }, { opacity: 1 }], MS);
  // The real one would come back by itself if anything went wrong.
  const hidden = bubble.animate([{ opacity: 0 }, { opacity: 0 }], MS * 5);

  // Not `scrollHeight`, which changes while the content slides.
  const sizes = () => `${list.clientHeight} ${content.offsetHeight}`;
  const before = sizes();
  const land = () => {
    if (!flying.delete(land)) return;
    room.disconnect();
    READER.forEach((event) => list.removeEventListener(event, land));
    hidden.cancel();
    rest.finish();
    sky.remove();
  };
  // At once when its place is no longer where it was.
  const room = new ResizeObserver(() => sizes() !== before && land());
  flying.add(land);
  room.observe(list);
  room.observe(content);
  READER.forEach((event) => list.addEventListener(event, land, { passive: true }));
  rise.onfinish = () => void there.then(land);
}
