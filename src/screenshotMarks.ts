// What can be drawn on a screenshot or photo. Every mark stays an object of its
// own until the picture is finished, so it can still be moved, changed or removed.
// All numbers are pixels of the picture, whatever size it is shown at.

export type Point = { x: number; y: number };
export type Rect = { x: number; y: number; width: number; height: number };

type MarkOf<Kind, Shape> = Kind extends string
  ? { kind: Kind; id: number; color: string; /** How thick lines are. Text, numbers and hidden areas grow with it. */ size: number } & Shape
  : never;
export type StrokeMark = MarkOf<"pen" | "highlight", { points: Point[] }>;
export type LineMark = MarkOf<"line" | "arrow", { from: Point; to: Point }>;
export type BoxMark = MarkOf<"rectangle" | "ellipse" | "hide", { rect: Rect }>;
export type TextMark = MarkOf<"text", { at: Point; text: string }>;
export type StepMark = MarkOf<"step", { at: Point }>;
export type Mark = StrokeMark | LineMark | BoxMark | TextMark | StepMark;

export const TEXT_LINE_HEIGHT = 1.25;
export const textFont = (size: number) => `800 ${textHeight(size)}px Lato, Arial, sans-serif`;
export const textHeight = (size: number) => size * 5;
const stepRadius = (size: number) => size * 3.2;
const highlightWidth = (size: number) => size * 4;

export const rectFrom = (a: Point, b: Point): Rect => ({
  x: Math.min(a.x, b.x),
  y: Math.min(a.y, b.y),
  width: Math.abs(b.x - a.x),
  height: Math.abs(b.y - a.y),
});

/** The part of `rect` that lies inside of `area`. */
export function rectWithin(rect: Rect, area: Rect): Rect {
  const x = Math.min(Math.max(rect.x, area.x), area.x + area.width);
  const y = Math.min(Math.max(rect.y, area.y), area.y + area.height);
  return {
    x,
    y,
    width: Math.max(0, Math.min(rect.x + rect.width, area.x + area.width) - x),
    height: Math.max(0, Math.min(rect.y + rect.height, area.y + area.height) - y),
  };
}

/** With Shift, boxes become squares and lines snap to steps of 45 degrees. */
export function straighten(from: Point, to: Point, square: boolean): Point {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (square) {
    const side = Math.max(Math.abs(dx), Math.abs(dy));
    return { x: from.x + (dx < 0 ? -side : side), y: from.y + (dy < 0 ? -side : side) };
  }
  const angle = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
  const length = Math.hypot(dx, dy);
  return { x: from.x + Math.cos(angle) * length, y: from.y + Math.sin(angle) * length };
}

/** Black or white, whichever can be read on this color. */
function inkOn(color: string) {
  const [r, g, b] = [1, 3, 5].map((start) => parseInt(color.slice(start, start + 2), 16));
  return r * 0.299 + g * 0.587 + b * 0.114 > 160 ? "#0f172a" : "#ffffff";
}

function traceStroke(ctx: CanvasRenderingContext2D, points: Point[]) {
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  // Curves through the middle of every two points, so that quick strokes have no corners.
  for (let index = 1; index < points.length - 1; index += 1) {
    const next = points[index + 1];
    ctx.quadraticCurveTo(points[index].x, points[index].y, (points[index].x + next.x) / 2, (points[index].y + next.y) / 2);
  }
  const last = points[points.length - 1];
  ctx.lineTo(last.x, last.y);
}

function drawArrow(ctx: CanvasRenderingContext2D, { from, to, size }: LineMark) {
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  if (length < 1) return;
  const angle = Math.atan2(to.y - from.y, to.x - from.x);
  const head = Math.min(size * 4.6, length * 0.6);
  const side = (turn: number): Point => ({ x: to.x - head * Math.cos(angle + turn), y: to.y - head * Math.sin(angle + turn) });
  const [left, right] = [side(-0.46), side(0.46)];

  ctx.beginPath();
  ctx.moveTo(from.x, from.y);
  ctx.lineTo(to.x - Math.cos(angle) * head * 0.7, to.y - Math.sin(angle) * head * 0.7);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(to.x, to.y);
  ctx.lineTo(left.x, left.y);
  ctx.lineTo(right.x, right.y);
  ctx.closePath();
  ctx.lineWidth = size * 0.5;
  ctx.fill();
  ctx.stroke();
}

/** Makes what is there so far unreadable. The squares are larger than a line of text, because small ones can be guessed. */
function drawHidden(ctx: CanvasRenderingContext2D, { rect, size }: BoxMark) {
  const { e, f } = ctx.getTransform();
  const canvas = ctx.canvas;
  const area = rectWithin({ x: rect.x + e, y: rect.y + f, width: rect.width, height: rect.height }, { x: 0, y: 0, width: canvas.width, height: canvas.height });
  const x = Math.floor(area.x);
  const y = Math.floor(area.y);
  const width = Math.min(canvas.width, Math.ceil(area.x + area.width)) - x;
  const height = Math.min(canvas.height, Math.ceil(area.y + area.height)) - y;
  if (width < 1 || height < 1) return;

  const block = Math.max(12, size * 6);
  const small = document.createElement("canvas");
  small.width = Math.max(1, Math.round(width / block));
  small.height = Math.max(1, Math.round(height / block));
  const smallCtx = small.getContext("2d");
  if (!smallCtx) return;
  smallCtx.imageSmoothingQuality = "high";
  smallCtx.drawImage(canvas, x, y, width, height, 0, 0, small.width, small.height);

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(x, y, width, height);
  ctx.drawImage(small, x, y, width, height);
}

/** `step` is the number shown in a "step" mark. */
export function drawMark(ctx: CanvasRenderingContext2D, mark: Mark, step: number) {
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = mark.color;
  ctx.fillStyle = mark.color;
  ctx.lineWidth = mark.size;

  if (mark.kind === "pen" || mark.kind === "highlight") {
    traceStroke(ctx, mark.points);
    if (mark.kind === "highlight") {
      // Like ink on paper, so dark writing stays dark. The second, thin layer is for dark pictures, where ink would not show.
      ctx.lineWidth = highlightWidth(mark.size);
      ctx.globalCompositeOperation = "multiply";
      ctx.globalAlpha = 0.6;
      ctx.stroke();
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 0.22;
    }
    ctx.stroke();
  } else if (mark.kind === "line") {
    ctx.beginPath();
    ctx.moveTo(mark.from.x, mark.from.y);
    ctx.lineTo(mark.to.x, mark.to.y);
    ctx.stroke();
  } else if (mark.kind === "arrow") {
    drawArrow(ctx, mark);
  } else if (mark.kind === "rectangle") {
    const { x, y, width, height } = mark.rect;
    ctx.strokeRect(x, y, width, height);
  } else if (mark.kind === "ellipse") {
    const { x, y, width, height } = mark.rect;
    ctx.beginPath();
    ctx.ellipse(x + width / 2, y + height / 2, width / 2, height / 2, 0, 0, Math.PI * 2);
    ctx.stroke();
  } else if (mark.kind === "hide") {
    drawHidden(ctx, mark);
  } else if (mark.kind === "text") {
    ctx.font = textFont(mark.size);
    ctx.textBaseline = "middle";
    const line = textHeight(mark.size) * TEXT_LINE_HEIGHT;
    // A thin edge keeps it readable on any picture.
    ctx.strokeStyle = inkOn(mark.color);
    ctx.lineWidth = mark.size * 0.8;
    mark.text.split("\n").forEach((text, index) => {
      ctx.strokeText(text, mark.at.x, mark.at.y + line * (index + 0.5));
      ctx.fillText(text, mark.at.x, mark.at.y + line * (index + 0.5));
    });
  } else {
    const radius = stepRadius(mark.size);
    ctx.beginPath();
    ctx.arc(mark.at.x, mark.at.y, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = inkOn(mark.color);
    ctx.lineWidth = mark.size * 0.45;
    ctx.stroke();
    ctx.fillStyle = inkOn(mark.color);
    ctx.font = `800 ${radius * (step > 9 ? 0.95 : 1.2)}px Lato, Arial, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(step), mark.at.x, mark.at.y + radius * 0.06);
  }
  ctx.restore();
}

/** Draws the part `area` of the picture with its marks. The canvas takes the size of that part. */
export function drawPicture(canvas: HTMLCanvasElement, image: HTMLImageElement, marks: Mark[], area: Rect) {
  const width = Math.max(1, Math.round(area.width));
  const height = Math.max(1, Math.round(area.height));
  // Setting the size empties the canvas and is slow, so only when it changes.
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, width, height);
  ctx.translate(-Math.round(area.x), -Math.round(area.y));
  ctx.drawImage(image, 0, 0);
  let step = 0;
  for (const mark of marks) {
    if (mark.kind === "step") step += 1;
    drawMark(ctx, mark, step);
  }
}

let measuring: CanvasRenderingContext2D | null = null;
export function textBox(text: string, size: number) {
  measuring ??= document.createElement("canvas").getContext("2d");
  const lines = text.split("\n");
  if (measuring) measuring.font = textFont(size);
  return {
    width: Math.max(size * 2, ...lines.map((line) => measuring?.measureText(line).width ?? 0)),
    height: lines.length * textHeight(size) * TEXT_LINE_HEIGHT,
  };
}

/** The box around a mark, for the frame that shows it is selected. */
export function boundsOf(mark: Mark): Rect {
  if (mark.kind === "pen" || mark.kind === "highlight") {
    const xs = mark.points.map((point) => point.x);
    const ys = mark.points.map((point) => point.y);
    const box = rectFrom({ x: Math.min(...xs), y: Math.min(...ys) }, { x: Math.max(...xs), y: Math.max(...ys) });
    const edge = (mark.kind === "highlight" ? highlightWidth(mark.size) : mark.size) / 2;
    return { x: box.x - edge, y: box.y - edge, width: box.width + edge * 2, height: box.height + edge * 2 };
  }
  if (mark.kind === "line" || mark.kind === "arrow") return rectFrom(mark.from, mark.to);
  if (mark.kind === "text") return { ...mark.at, ...textBox(mark.text, mark.size) };
  if (mark.kind === "step") {
    const radius = stepRadius(mark.size);
    return { x: mark.at.x - radius, y: mark.at.y - radius, width: radius * 2, height: radius * 2 };
  }
  return mark.rect;
}

function distanceToLine(point: Point, a: Point, b: Point) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const along = Math.min(1, Math.max(0, ((point.x - a.x) * dx + (point.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(point.x - a.x - dx * along, point.y - a.y - dy * along);
}

/** Whether a press at `point` means this mark. `slack` is how far off it may be. */
export function isOnMark(mark: Mark, point: Point, slack: number): boolean {
  if (mark.kind === "pen" || mark.kind === "highlight") {
    const reach = (mark.kind === "highlight" ? highlightWidth(mark.size) : mark.size) / 2 + slack;
    return mark.points.some((a, index) => distanceToLine(point, a, mark.points[index + 1] ?? a) <= reach);
  }
  if (mark.kind === "line" || mark.kind === "arrow") return distanceToLine(point, mark.from, mark.to) <= mark.size / 2 + slack;

  const { x, y, width, height } = boundsOf(mark);
  const inside = point.x >= x - slack && point.x <= x + width + slack && point.y >= y - slack && point.y <= y + height + slack;
  if (!inside) return false;
  // Frames are hollow: what lies in them can still be reached.
  const reach = mark.size / 2 + slack;
  if (mark.kind === "rectangle") return point.x <= x + reach || point.x >= x + width - reach || point.y <= y + reach || point.y >= y + height - reach;
  if (mark.kind === "ellipse") {
    const [rx, ry] = [width / 2, height / 2];
    const angle = Math.atan2((point.y - y - ry) * rx, (point.x - x - rx) * ry);
    return Math.hypot(point.x - x - rx - rx * Math.cos(angle), point.y - y - ry - ry * Math.sin(angle)) <= reach;
  }
  return true;
}

export function moveMark(mark: Mark, dx: number, dy: number): Mark {
  const moved = (point: Point): Point => ({ x: point.x + dx, y: point.y + dy });
  if (mark.kind === "pen" || mark.kind === "highlight") return { ...mark, points: mark.points.map(moved) };
  if (mark.kind === "line" || mark.kind === "arrow") return { ...mark, from: moved(mark.from), to: moved(mark.to) };
  if (mark.kind === "text" || mark.kind === "step") return { ...mark, at: moved(mark.at) };
  return { ...mark, rect: { ...mark.rect, ...moved(mark.rect) } };
}

/** Handles are named by compass direction. "n" moves only the upper edge, "nw" two edges. */
export type Side = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";
export const SIDES: Side[] = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];
export const sidePoint = (rect: Rect, side: Side): Point => ({
  x: rect.x + (side.includes("w") ? 0 : side.includes("e") ? rect.width : rect.width / 2),
  y: rect.y + (side.includes("n") ? 0 : side.includes("s") ? rect.height : rect.height / 2),
});

export function resizeRect(rect: Rect, side: Side, dx: number, dy: number): Rect {
  const left = rect.x + (side.includes("w") ? dx : 0);
  const right = rect.x + rect.width + (side.includes("e") ? dx : 0);
  const top = rect.y + (side.includes("n") ? dy : 0);
  const bottom = rect.y + rect.height + (side.includes("s") ? dy : 0);
  return rectFrom({ x: left, y: top }, { x: right, y: bottom });
}
