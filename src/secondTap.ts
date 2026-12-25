import { onTouchScreen } from "./platform";

/** A button or link is hit as a whole, whatever part of it lies under the finger. */
const hitThing = (element: Element | null) => element?.closest("a, button") ?? element;

let isRepeated = false;

/** For what changes back and forth with each tap: true while the second tap of a double tap would change it back. */
export const isRepeatedTap = () => isRepeated;

/**
 * Many people tap twice, and on an iPhone this website once needed it. The second tap is meant for what
 * the first one hit. If that has given way to something else by then, such as the list of chats to the
 * messages of one, it must not act on what has come up under the finger.
 */
if (onTouchScreen()) {
  let last = { thing: null as Element | null, x: 0, y: 0, time: -Infinity, hasClicked: false };
  let goesAstray = false;

  const onPress = (event: MouseEvent) => {
    const { clientX: x, clientY: y, timeStamp: time } = event;
    const thing = hitThing(event.target as Element);
    // `detail` alone does not tell. An iPhone sometimes sends only the second click of a quick double tap, or the first
    // one after it.
    const isSecond = time - last.time < (event.detail > 1 ? 1000 : 350) && Math.hypot(x - last.x, y - last.y) < 40;
    goesAstray = isSecond && hitThing(document.elementFromPoint(last.x, last.y)) !== last.thing;
    isRepeated = isSecond && last.hasClicked && last.thing === thing;
    if (goesAstray) keepBack(event);
    else last = { thing, x, y, time, hasClicked: false };
  };
  const onClick = (event: MouseEvent) => {
    // A click from the code or the keyboard has a `detail` of 0.
    if (goesAstray && event.detail) keepBack(event);
    else last.hasClicked = true;
  };
  const keepBack = (event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
  };

  window.addEventListener("mousedown", onPress, true);
  window.addEventListener("click", onClick, true);

  // Safari zooms in on what a double tap hit, unless the page has dealt with the click. Two fingers still zoom.
  window.addEventListener("click", (event) => {
    if (!(event.target as Element).closest("a, label, input, video, audio, [contenteditable]")) event.preventDefault();
  });
}
