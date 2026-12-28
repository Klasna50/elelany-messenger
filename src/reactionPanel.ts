import { onTouchScreen } from "./platform";

const GAP = 8;

/** The list a message lies in, which cuts off whatever reaches out of it. */
function scrollerOf(element: Element) {
  let parent = element.parentElement;
  while (parent && !/auto|scroll/.test(getComputedStyle(parent).overflowY)) parent = parent.parentElement;
  return parent;
}

const between = (value: number, low: number, high: number) => Math.max(low, Math.min(value, high));

/**
 * Puts a message's emojis where all of them can be seen. For a finger they stand above the
 * message, out from under the hand. For a mouse they stand beside the buttons, or above
 * them where a short message leaves no room at the side.
 */
export function placeReactionPanel({ panel, message, bubble, buttons, forFinger, mine }: {
  panel: HTMLElement;
  /** What `left` and `top` of the panel count from. */
  message: HTMLElement;
  bubble: HTMLElement;
  buttons: HTMLElement;
  forFinger: boolean;
  mine: boolean;
}) {
  const scroller = scrollerOf(message);
  if (!scroller) return;
  const view = scroller.getBoundingClientRect();
  const from = message.getBoundingClientRect();
  const bubbleBox = bubble.getBoundingClientRect();
  const bar = buttons.getBoundingClientRect();
  const { offsetWidth: width, offsetHeight: height } = panel;

  // The buttons of the newest message can lie half behind the message box.
  const hidden = bar.bottom + GAP - view.bottom;
  const scrollBy = forFinger && hidden > 0 && hidden < 100 ? Math.min(hidden, scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop) : 0;
  if (scrollBy > 0) scroller.scrollBy({ top: scrollBy, behavior: "smooth" });

  let left = bar.right + GAP;
  let top = bar.top + (bar.height - height) / 2;
  if (forFinger) {
    left = mine ? bubbleBox.right - width : bubbleBox.left;
    top = bubbleBox.top - height - 4;
  } else if (left + width > view.right - GAP) {
    left = bar.left;
    top = bar.top - height - GAP;
    if (top < view.top + GAP) top = bar.bottom + GAP;
  }
  left = between(left, view.left + GAP, view.right - GAP - width);
  top = between(top, view.top + GAP + scrollBy, view.bottom - GAP - height + scrollBy);
  panel.style.left = `${left - from.left}px`;
  panel.style.top = `${top - from.top}px`;
}

/** Moves the menu of a message to the left, and for a finger down as well, as far as it would reach out of the list. */
export function keepMenuInList(menu: HTMLElement) {
  const scroller = scrollerOf(menu);
  if (!scroller) return;
  menu.style.left = "0px";
  menu.style.marginBottom = "";
  const box = menu.getBoundingClientRect();
  const view = scroller.getBoundingClientRect();
  const excess = box.right - (view.right - GAP);
  if (excess > 0) menu.style.left = `${-excess}px`;
  const hidden = view.top + GAP - box.top;
  if (onTouchScreen() && hidden > 0) menu.style.marginBottom = `${GAP - hidden}px`;
}

/** For a row that goes on out of sight: a wheel moves it sideways, it fades where there is more, and it shows what is added. */
export function scrollSideways(row: HTMLElement) {
  let count = row.childElementCount;
  const showWhereMore = () => {
    row.toggleAttribute("data-more-before", row.scrollLeft > 1);
    row.toggleAttribute("data-more-after", row.scrollLeft < row.scrollWidth - row.clientWidth - 1);
  };
  const onWheel = (event: WheelEvent) => {
    if (row.scrollWidth <= row.clientWidth || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
    // The chat behind stays where it is, also at the row's ends.
    event.preventDefault();
    row.scrollLeft += event.deltaY * (event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 : 1);
  };
  const changes = new MutationObserver(() => {
    if (row.childElementCount > count) row.scrollLeft = row.scrollWidth;
    count = row.childElementCount;
    showWhereMore();
  });

  showWhereMore();
  changes.observe(row, { childList: true });
  row.addEventListener("scroll", showWhereMore, { passive: true });
  row.addEventListener("wheel", onWheel, { passive: false });
  return () => {
    changes.disconnect();
    row.removeEventListener("scroll", showWhereMore);
    row.removeEventListener("wheel", onWheel);
  };
}
