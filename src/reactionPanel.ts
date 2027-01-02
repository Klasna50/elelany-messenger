const GAP = 8;

/** The list a message lies in, which cuts off whatever reaches out of it. */
function scrollerOf(element: Element) {
  let parent = element.parentElement;
  while (parent && !/auto|scroll/.test(getComputedStyle(parent).overflowY)) parent = parent.parentElement;
  return parent;
}

const between = (value: number, low: number, high: number) => Math.max(low, Math.min(value, high));

/**
 * Puts a message's emojis where all of them can be seen: beside the buttons, or above
 * them where a short message leaves no room at the side.
 */
export function placeReactionPanel({ panel, message, buttons }: {
  panel: HTMLElement;
  /** What `left` and `top` of the panel count from. */
  message: HTMLElement;
  buttons: HTMLElement;
}) {
  const scroller = scrollerOf(message);
  if (!scroller) return;
  const view = scroller.getBoundingClientRect();
  const from = message.getBoundingClientRect();
  const bar = buttons.getBoundingClientRect();
  const { offsetWidth: width, offsetHeight: height } = panel;

  let left = bar.right + GAP;
  let top = bar.top + (bar.height - height) / 2;
  if (left + width > view.right - GAP) {
    left = bar.left;
    top = bar.top - height - GAP;
    if (top < view.top + GAP) top = bar.bottom + GAP;
  }
  left = between(left, view.left + GAP, view.right - GAP - width);
  top = between(top, view.top + GAP, view.bottom - GAP - height);
  panel.style.left = `${left - from.left}px`;
  panel.style.top = `${top - from.top}px`;
}

/** Moves the menu of a message to the left, as far as it would reach out of the list. */
export function keepMenuInList(menu: HTMLElement) {
  const scroller = scrollerOf(menu);
  if (!scroller) return;
  menu.style.left = "0px";
  const box = menu.getBoundingClientRect();
  const view = scroller.getBoundingClientRect();
  const excess = box.right - (view.right - GAP);
  if (excess > 0) menu.style.left = `${-excess}px`;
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
