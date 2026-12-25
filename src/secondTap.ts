import { onTouchScreen } from "./platform";

/** A button or link is hit as a whole, whatever part of it lies under the finger. */
const hitThing = (element: Element | null) => element?.closest("a, button") ?? element;

/**
 * Many people tap twice, and on an iPhone this website once needed it. The second tap is meant for what
 * the first one hit. If that has given way to something else by then, such as the list of chats to the
 * messages of one, it must not act on what has come up under the finger.
 */
if (onTouchScreen()) {
  let first: { thing: Element | null; x: number; y: number; time: number } | undefined;
  let goesAstray = false;

  const onTap = (event: MouseEvent) => {
    if (event.type === "mousedown") {
      const { clientX: x, clientY: y, timeStamp: time } = event;
      goesAstray =
        event.detail > 1 && first !== undefined && time - first.time < 1000 && hitThing(document.elementFromPoint(first.x, first.y)) !== first.thing;
      if (!goesAstray) first = { thing: hitThing(event.target as Element), x, y, time };
    }
    if (!goesAstray || event.detail < 2) return;
    event.preventDefault();
    event.stopPropagation();
  };

  for (const type of ["mousedown", "click"] as const) window.addEventListener(type, onTap, true);
}
