import { canMove } from "./messageMotion";

/**
 * The phone's emoji picker slides in below the message box, and lifts that and the chat.
 *
 * A picker that grows in height would have the phone lay out the page anew for every picture of the movement, and
 * on a busy phone only three or four of them were ever seen. So here the page changes once, and only `transform`
 * moves, which the phone does by itself.
 *
 * The chat must not be scrolled for that: an iPhone shows a new `scrollTop` a few pictures later than everything else
 * (messageMotion.ts). So as long as the picker is there, the messages are drawn up by a negative margin instead,
 * and `scrollTop` stays as it is. `reachTop` makes a true scroll position of it when somebody reads that far up.
 * A message box that grows line by line does the same (followNewest.ts).
 */

const MS = 300;
const EASING = "cubic-bezier(0.32, 0.72, 0, 1)";
const NEAR_THE_TOP = 300;

type Parts = { list: HTMLElement; content: HTMLElement; box: HTMLElement; picker: HTMLElement };

function partsOf(picker: HTMLElement): Parts | null {
  const list = picker.parentElement?.querySelector<HTMLElement>(".message-flow-surface");
  const content = list?.querySelector<HTMLElement>("[data-messages]");
  const box = picker.parentElement?.querySelector<HTMLElement>(".composer-shell");
  return list && content && box ? { list, content, box, picker } : null;
}

const between = (value: number, low: number, high: number) => Math.max(low, Math.min(value, high));
export const drawnUp = (content: HTMLElement) => -parseFloat(content.style.marginTop || "0");
export const drawUp = (content: HTMLElement, by: number) => {
  content.style.marginTop = by > 0 ? `${-by}px` : "";
};

/** Where the messages end, seen from the list's upper edge before it is scrolled. */
export function endOf(content: HTMLElement) {
  const last = content.lastElementChild as HTMLElement | null;
  return last ? content.offsetTop + last.offsetTop + last.offsetHeight + parseFloat(getComputedStyle(content).paddingBottom) : 0;
}

/** Another chat, or none: its messages stand where they belong. */
export function letDown(list: HTMLElement | null) {
  const content = list?.querySelector<HTMLElement>("[data-messages]");
  if (content) drawUp(content, 0);
}

/** The first messages lie above the edge while the chat is drawn up. To be called once the list is at rest. */
export function reachTop(list: HTMLElement) {
  const content = list.querySelector<HTMLElement>("[data-messages]");
  const by = content ? drawnUp(content) : 0;
  if (!content || !by || list.scrollTop > NEAR_THE_TOP || list.style.marginBottom) return;
  drawUp(content, 0);
  list.scrollTop += by;
}

/** Takes on its present height at once, whatever transition the stylesheet has for it. */
export function settleHeight(element: HTMLElement) {
  element.style.transition = "none";
  void element.offsetHeight;
  element.style.transition = "";
}

/**
 * Starts the movement. The picker has to have its full height already, or still. Returns what ends it, in the same
 * moment in which the picker gets the height that it keeps; that says how far it had come, from 0 (away) to 1 (there).
 */
export function slidePicker(picker: HTMLElement, opens: boolean, from: number, whenThere: () => void): (() => number) | null {
  const parts = partsOf(picker);
  // A message box as high as the screen would uncover the chat behind it.
  if (!parts || !canMove() || parts.box.hasAttribute("data-full")) return null;
  const { list, content, box } = parts;

  // Closed, it still is as high as the phone's own bar at the bottom.
  const way = picker.offsetHeight - picker.querySelector<HTMLElement>(".phone-picker-home")!.offsetHeight;
  if (way <= 0) return null;

  // Up to here nothing has asked for the new layout. The list keeps the room that it has without the picker, below the message box.
  const place = list.scrollTop;
  list.style.marginBottom = `${-way}px`;
  const before = drawnUp(content);
  let lift: number;
  if (opens) {
    // A chat that does not fill the screen makes way only as far as it has to.
    const room = list.clientHeight - way - parseFloat(getComputedStyle(list).paddingBottom);
    lift = between(endOf(content) - place - room, 0, way);
  } else {
    lift = Math.min(way, place + before);
    drawUp(content, before - lift);
    if (lift > before) list.scrollTop = place - (lift - before);
  }

  const timing: KeyframeAnimationOptions = { duration: MS, easing: EASING, fill: "both" };
  const goal = opens ? 1 : 0;
  const move = (element: HTMLElement, at: (there: number) => number) =>
    element.animate([from, goal].map((there) => ({ transform: `translateY(${at(there)}px)` })), timing);
  // Above the messages, which now lie below them.
  [box, picker].forEach((element) => (element.style.zIndex = "20"));
  box.style.backgroundColor = "rgb(var(--surface))";
  const moves = [move(content, (there) => -lift * there), move(box, (there) => way * (1 - there)), move(picker, (there) => way * (1 - there))];
  // Its upper edge would stay in sight where the home bar is, and vanish at the end.
  moves.push(picker.querySelector(".phone-picker-panel")!.animate([{ opacity: from }, { opacity: goal }], timing));
  moves[1].onfinish = whenThere;
  // In case the page goes out of sight on the way.
  const timer = window.setTimeout(whenThere, MS * 4);

  return () => {
    window.clearTimeout(timer);
    // Before anything asks for the layout: closed, the picker is low by now, and with the extra room as well the list
    // would be too high for its scroll position. An iPhone moves that at once, and the chat ends up a picker too far up.
    list.style.marginBottom = "";
    const there = 1 - new DOMMatrix(getComputedStyle(box).transform).m42 / way;
    moves.forEach((each) => each.cancel());
    [box, picker].forEach((element) => (element.style.zIndex = ""));
    box.style.backgroundColor = "";
    if (opens) drawUp(content, before + lift);
    return between(there, 0, 1);
  };
}
