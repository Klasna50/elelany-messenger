import { useLayoutEffect, useRef, type RefObject } from "react";

// Fingers on an open photo, as in WhatsApp: two zoom, one moves a photo that is zoomed, a double tap zooms in
// and out. At its normal size a swipe to the side draws in the next photo, which lies beside this one, and one up
// or down takes the photo along and lets it fly back to its place in the chat.

const MOST = 6;
const DOUBLE_TAP = 2.5;
const DOUBLE_TAP_MS = 300;
/** Left to the phone, whose own way back starts at the edge. */
const SCREEN_EDGE = 24;
const MOVE_MS = 240;
const EASE = "cubic-bezier(0.25, 0.8, 0.3, 1)";
/** Between two photos lying side by side. */
export const PHOTO_GAP = 24;
/** The corners of a photo in the chat, if it cannot be seen there. */
const CORNER = 20;

type Point = { x: number; y: number };
type Place = Point & { scale: number };
const HOME: Place = { x: 0, y: 0, scale: 1 };

const between = (value: number, low: number, high: number) => Math.max(low, Math.min(value, high));
const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export type PictureGestures = { zoomBy: (factor: number) => void };

export function usePictureGestures({
  active,
  pictureKey,
  area,
  track,
  picture,
  around,
  hasSide,
  onSide,
  onClose,
  findOrigin,
}: {
  active: boolean;
  /** Another photo starts at its normal size, and the row with its neighbours back in the middle. */
  pictureKey: string;
  /** Where the fingers are felt. */
  area: RefObject<HTMLElement>;
  /** The row in which the photos lie side by side. */
  track: RefObject<HTMLElement>;
  /** What moves: a box around the photo. */
  picture: RefObject<HTMLElement>;
  /** What fades while the photo is taken away: the ground and the bars. */
  around: () => HTMLElement[];
  /** 1 is the next file, -1 the one before. */
  hasSide: (step: 1 | -1) => boolean;
  /** Has to draw at once, or the old photo would be seen again for a moment. */
  onSide: (step: 1 | -1) => void;
  onClose: () => void;
  /** The same photo in the chat, if it can be seen there. */
  findOrigin: () => HTMLElement | null;
}): RefObject<PictureGestures> {
  const latest = useRef({ around, hasSide, onSide, onClose, findOrigin });
  latest.current = { around, hasSide, onSide, onClose, findOrigin };
  const api = useRef<PictureGestures>({ zoomBy: () => undefined });
  const reset = useRef<() => void>(() => undefined);

  useLayoutEffect(() => {
    const field = area.current;
    if (!active || !field) return;

    let at = HOME;
    let isGone = false;
    const fingers = new Map<number, Point>();
    /** What the fingers are doing, and how all stood when they began. */
    let doing: "" | "pinch" | "move" | "side" | "away" = "";
    let begin = { at, middle: { x: 0, y: 0 }, distance: 1, time: 0 };
    let lastTap = { x: 0, y: 0, time: -Infinity };
    let moves: Array<Point & { time: number }> = [];
    let tookPart = 0;

    /** How far the row is pulled to the side, and what is left to do when it slides on by itself. */
    let pulled = 0;
    let arrive: (() => void) | null = null;
    let arrival = 0;
    let corner = CORNER;

    const put = (next: Place, slowly = false) => {
      at = next;
      const box = picture.current;
      if (!box) return;
      box.style.transition = slowly && !calm() ? `transform ${MOVE_MS}ms ${EASE}` : "none";
      box.style.transform = next.scale === 1 && !next.x && !next.y ? "" : `translate3d(${next.x}px, ${next.y}px, 0) scale(${next.scale})`;
    };
    const pull = (x: number, ms = 0) => {
      pulled = x;
      const row = track.current;
      if (!row) return;
      row.style.transition = ms && !calm() ? `transform ${ms}ms ${EASE}` : "none";
      row.style.transform = x ? `translate3d(${x}px, 0, 0)` : "";
    };
    /** Corners as in the chat, as large as they look there. `part` is how much of them is there already. */
    const round = (part: number, scale: number, slowly = false) => {
      const image = picture.current?.querySelector("img");
      if (!image) return;
      image.style.transition = slowly && !calm() ? `border-radius ${MOVE_MS}ms ${EASE}` : "none";
      image.style.borderRadius = part ? `${(corner * part) / scale}px` : "";
    };
    const fade = (opacity: number, slowly = false) => {
      for (const part of latest.current.around()) {
        part.style.transition = slowly && !calm() ? `opacity ${MOVE_MS}ms ease-out` : "none";
        part.style.opacity = opacity === 1 ? "" : String(opacity);
      }
    };
    /** From the middle of the field, which is also the photo's own middle. */
    const fromMiddle = ({ x, y }: Point): Point => {
      const view = field.getBoundingClientRect();
      return { x: x - view.left - view.width / 2, y: y - view.top - view.height / 2 };
    };
    /** No further than to the photo's own edges. */
    const inside = ({ x, y, scale }: Place): Place => {
      const image = picture.current?.querySelector("img");
      if (!image || scale <= 1) return HOME;
      const size = [image.offsetWidth, image.offsetHeight];
      if (image.dataset.sideways) size.reverse();
      const [wide, high] = [Math.max(0, (size[0] * scale - field.clientWidth) / 2), Math.max(0, (size[1] * scale - field.clientHeight) / 2)];
      return { x: between(x, -wide, wide), y: between(y, -high, high), scale };
    };
    /** What lies under this point stays there. */
    const zoomAround = (from: Place, point: Point, scale: number): Place => ({
      x: point.x - ((point.x - from.x) / from.scale) * scale,
      y: point.y - ((point.y - from.y) / from.scale) * scale,
      scale,
    });

    const start = (time: number) => {
      const [a, b] = [...fingers.values()];
      begin = {
        at,
        middle: fromMiddle(b ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } : a),
        distance: b ? Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)) : 1,
        time,
      };
    };

    const leave = (speed: number) => {
      const box = picture.current;
      if (!box) return;
      isGone = true;
      const origin = latest.current.findOrigin()?.getBoundingClientRect();
      const shape = box.querySelector("img")?.getBoundingClientRect();
      fade(0, true);
      box.style.transition = calm() ? "none" : `transform ${MOVE_MS}ms ${EASE}, opacity ${MOVE_MS}ms ease-in`;
      if (origin && shape?.width) {
        // The photo is drawn around its middle, so the middles have to meet.
        const scale = (at.scale * origin.width) / shape.width;
        const x = at.x + origin.left + origin.width / 2 - (shape.left + shape.width / 2);
        const y = at.y + origin.top + origin.height / 2 - (shape.top + shape.height / 2);
        box.style.transform = `translate3d(${x}px, ${y}px, 0) scale(${scale})`;
        round(1, scale, true);
      } else {
        const way = (at.y || speed) < 0 ? -1 : 1;
        box.style.transform = `translate3d(${at.x}px, ${way * window.innerHeight}px, 0) scale(${at.scale})`;
        box.style.opacity = "0";
      }
      window.setTimeout(() => latest.current.onClose(), calm() ? 0 : MOVE_MS);
    };

    const doubleTap = (point: Point) => put(at.scale > 1 ? HOME : inside(zoomAround(at, fromMiddle(point), DOUBLE_TAP)), true);

    const onDown = (event: PointerEvent) => {
      // Whoever swipes on quickly does not wait for the photo to arrive.
      arrive?.();
      if (isGone || event.button || fingers.size > 1 || (event.target as Element).closest("button, a")) return;
      if (!fingers.size && event.pointerType !== "mouse" && at.scale === 1 && (event.clientX < SCREEN_EDGE || event.clientX > window.innerWidth - SCREEN_EDGE)) return;
      field.setPointerCapture(event.pointerId);
      fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      tookPart = fingers.size === 1 ? 1 : 2;
      moves = [{ x: event.clientX, y: event.clientY, time: event.timeStamp }];
      if (fingers.size === 2) {
        if (doing === "away") {
          fade(1, true);
          round(0, 1, true);
        }
        if (doing === "side") pull(0, MOVE_MS);
        doing = "pinch";
      } else doing = "";
      start(event.timeStamp);
    };

    const onMove = (event: PointerEvent) => {
      if (isGone || !fingers.has(event.pointerId)) return;
      fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      moves = [...moves.slice(-4), { x: event.clientX, y: event.clientY, time: event.timeStamp }];
      const [a, b] = [...fingers.values()];

      if (doing === "pinch" && b) {
        const middle = fromMiddle({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
        // A little smaller than normal is possible, and springs back.
        const scale = between((begin.at.scale * Math.hypot(a.x - b.x, a.y - b.y)) / begin.distance, 0.7, MOST);
        const next = zoomAround(begin.at, begin.middle, scale);
        return put({ ...next, x: next.x + middle.x - begin.middle.x, y: next.y + middle.y - begin.middle.y });
      }

      const now = fromMiddle(a);
      const [x, y] = [now.x - begin.middle.x, now.y - begin.middle.y];
      if (!doing && Math.hypot(x, y) > 8) {
        doing = at.scale > 1 ? "move" : Math.abs(y) > Math.abs(x) ? "away" : "side";
        const origin = doing === "away" && latest.current.findOrigin();
        if (origin) corner = parseFloat(getComputedStyle(origin).borderTopLeftRadius) || 0;
      }
      if (doing === "move") put(inside({ x: begin.at.x + x, y: begin.at.y + y, scale: at.scale }));
      // Where nothing follows, the photo only gives way a little.
      if (doing === "side") pull(latest.current.hasSide(x < 0 ? 1 : -1) ? x : x * 0.3);
      if (doing === "away") {
        const gone = Math.min(1, Math.abs(y) / (field.clientHeight * 0.7));
        put({ x, y, scale: 1 - gone * 0.35 });
        round(Math.min(1, Math.abs(y) / 60), at.scale);
        fade(1 - Math.min(1, gone * 1.5));
      }
    };

    const onUp = (event: PointerEvent) => {
      if (isGone || !fingers.delete(event.pointerId)) return;
      if (fingers.size) {
        // One finger is left of two: it moves the photo from here.
        doing = at.scale > 1 ? "move" : "pinch";
        return start(event.timeStamp);
      }
      const was = doing;
      doing = "";
      if (event.type === "pointercancel") {
        fade(1, true);
        round(0, 1, true);
        if (pulled) pull(0, MOVE_MS);
        return put(inside(at), true);
      }
      const first = moves[0];
      const last = moves[moves.length - 1];
      const time = Math.max(1, last.time - first.time);
      // A finger that rested before it was lifted has no speed left.
      const speed = event.timeStamp - last.time > 80 ? { x: 0, y: 0 } : { x: (last.x - first.x) / time, y: (last.y - first.y) / time };

      if (was === "away") {
        if (Math.abs(at.y) > field.clientHeight * 0.16 || (Math.abs(speed.y) > 0.5 && Math.abs(at.y) > 24)) return leave(speed.y);
        fade(1, true);
        round(0, 1, true);
        return put(HOME, true);
      }
      if (was === "side") {
        const step = pulled < 0 ? 1 : -1;
        const turnsBack = Math.abs(speed.x) > 0.3 && Math.sign(speed.x) === step;
        if (turnsBack || !latest.current.hasSide(step) || (Math.abs(pulled) < field.clientWidth * 0.3 && Math.abs(speed.x) < 0.3)) return pull(0, MOVE_MS);
        const goal = -step * (field.clientWidth + PHOTO_GAP);
        // On with about the speed of the finger.
        const ms = calm() ? 0 : between(Math.abs(goal - pulled) / Math.max(Math.abs(speed.x), 1.4), 140, 300);
        pull(goal, ms);
        arrive = () => {
          window.clearTimeout(arrival);
          arrive = null;
          latest.current.onSide(step);
        };
        arrival = window.setTimeout(arrive, ms);
        return;
      }
      if (was === "pinch") {
        // What was pinched too far comes back to where it may be, without a jump under the fingers.
        const next = inside(at);
        return put(next, next.x !== at.x || next.y !== at.y || next.scale !== at.scale);
      }
      if (!was && tookPart === 1) {
        const point = { x: event.clientX, y: event.clientY };
        const isSecond = event.timeStamp - lastTap.time < DOUBLE_TAP_MS && Math.hypot(point.x - lastTap.x, point.y - lastTap.y) < 40;
        lastTap = { ...point, time: isSecond ? -Infinity : event.timeStamp };
        if (isSecond) doubleTap(point);
      }
    };

    /** Two fingers on a laptop's pad arrive as a wheel with Ctrl. */
    const onWheel = (event: WheelEvent) => {
      if (isGone) return;
      event.preventDefault();
      if (!event.ctrlKey && at.scale > 1) return put(inside({ x: at.x - event.deltaX, y: at.y - event.deltaY, scale: at.scale }));
      const scale = between(at.scale * Math.exp(-event.deltaY * (event.ctrlKey ? 0.01 : 0.002)), 1, MOST);
      put(inside(zoomAround(at, fromMiddle({ x: event.clientX, y: event.clientY }), scale)));
    };

    api.current = { zoomBy: (factor) => put(inside(zoomAround(at, { x: 0, y: 0 }, between(at.scale * factor, 1, MOST))), true) };
    reset.current = () => {
      window.clearTimeout(arrival);
      arrive = null;
      pull(0);
      put(HOME);
      fade(1);
    };
    field.addEventListener("pointerdown", onDown);
    field.addEventListener("pointermove", onMove);
    field.addEventListener("pointerup", onUp);
    field.addEventListener("pointercancel", onUp);
    field.addEventListener("wheel", onWheel, { passive: false });
    // An iPhone could still take two fingers for zooming the whole page.
    const keepPage = (event: TouchEvent) => event.cancelable && event.preventDefault();
    field.addEventListener("touchmove", keepPage, { passive: false });
    return () => {
      window.clearTimeout(arrival);
      field.removeEventListener("pointerdown", onDown);
      field.removeEventListener("pointermove", onMove);
      field.removeEventListener("pointerup", onUp);
      field.removeEventListener("pointercancel", onUp);
      field.removeEventListener("wheel", onWheel);
      field.removeEventListener("touchmove", keepPage);
    };
  }, [active]);

  useLayoutEffect(() => reset.current(), [active, pictureKey]);

  return api;
}
