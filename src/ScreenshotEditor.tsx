import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { t, useLanguage, type TextKey } from "./language";
import { isPhoneApp } from "./platform";
import { usePressOutside } from "./pressOutside";
import {
  SIDES,
  TEXT_LINE_HEIGHT,
  boundsOf,
  drawPicture,
  isOnMark,
  moveMark,
  rectFrom,
  rectWithin,
  resizeRect,
  sidePoint,
  straighten,
  textBox,
  textHeight,
  type Mark,
  type Point,
  type Rect,
  type Side,
} from "./screenshotMarks";
import "./screenshotEditor.css";

type Tool = "move" | "pen" | "highlight" | "arrow" | "line" | "rectangle" | "ellipse" | "text" | "step" | "hide" | "eraser" | "crop";

const TOOLS: Array<{ id: Tool; label: TextKey; key: string; icon: string }> = [
  { id: "move", label: "Move", key: "V", icon: "M5.5 4l12.6 6.2-5.4 1.9-2.2 5.4z" },
  { id: "pen", label: "Pen", key: "P", icon: "M4.5 19.5l1-4.2L16.2 4.6a1.8 1.8 0 0 1 2.6 0l.6.6a1.8 1.8 0 0 1 0 2.6L8.7 18.5zM14.2 6.6l3.2 3.2" },
  { id: "highlight", label: "Highlighter", key: "H", icon: "M9 11.5l6.4-6.8 4 4-6.8 6.4zM9 11.5l-1.6 3.7 1.5 1.5 3.7-1.6M7.4 15.2L4.5 18h3.4l1-1.3M12 20h7.5" },
  { id: "arrow", label: "Arrow", key: "A", icon: "M5 19L19 5M10 5h9v9" },
  { id: "line", label: "Line", key: "L", icon: "M5 19L19 5" },
  { id: "rectangle", label: "Rectangle", key: "R", icon: "M6 5.5h12a1.5 1.5 0 0 1 1.5 1.5v10a1.5 1.5 0 0 1-1.5 1.5H6A1.5 1.5 0 0 1 4.5 17V7A1.5 1.5 0 0 1 6 5.5z" },
  { id: "ellipse", label: "Circle", key: "O", icon: "M12 4.5a7.5 7.5 0 1 1 0 15 7.5 7.5 0 0 1 0-15z" },
  { id: "text", label: "Text", key: "T", icon: "M5.5 7.5v-2h13v2M12 5.5v13M9.5 18.5h5" },
  { id: "step", label: "Numbers", key: "N", icon: "M12 4a8 8 0 1 1 0 16 8 8 0 0 1 0-16zM10.3 9.6L12.4 8v8" },
  { id: "hide", label: "Hide details", key: "B", icon: "M5 5h14v14H5zM5 9.7h14M5 14.3h14M9.7 5v14M14.3 5v14" },
  { id: "eraser", label: "Eraser", key: "E", icon: "M8.5 19l-4-4a1.6 1.6 0 0 1 0-2.2l7.8-7.8a1.6 1.6 0 0 1 2.2 0l4.5 4.5a1.6 1.6 0 0 1 0 2.2L11.7 19zM8.6 8.7l6.7 6.7M8.5 19H20" },
  { id: "crop", label: "Crop", key: "C", icon: "M7.5 3v13.5H21M3 7.5h13.5V21" },
];

const COLORS = ["#ef4444", "#f97316", "#facc15", "#22c55e", "#0ea5e9", "#a855f7", "#0f172a", "#ffffff"];
const ICONS = {
  close: "M6 6l12 12M18 6L6 18",
  undo: "M8.5 5L4.5 9l4 4M4.5 9H14a5.5 5.5 0 0 1 0 11H9",
  redo: "M15.5 5l4 4-4 4M19.5 9H10a5.5 5.5 0 0 0 0 11h5",
  copy: "M9 9h10.5v10.5H9zM5.5 15h-1V4.5H15v1",
  save: "M12 4v11M7.5 10.5L12 15l4.5-4.5M5 19.5h14",
  retake: "M4.5 8V6A1.5 1.5 0 0 1 6 4.5h2M16 4.5h2A1.5 1.5 0 0 1 19.5 6v2M19.5 16v2a1.5 1.5 0 0 1-1.5 1.5h-2M8 19.5H6A1.5 1.5 0 0 1 4.5 18v-2M12 9.2a2.8 2.8 0 1 1 0 5.6 2.8 2.8 0 0 1 0-5.6z",
  trash: "M5 7h14M9.5 7V4.5h5V7M7 7l.8 12.5h8.4L17 7M10.3 10.5v5.5M13.7 10.5v5.5",
  add: "M5 12.5l4.5 4.5L19 7",
};

const SMALLEST_SIZE = 2;
const LARGEST_SIZE = 18;
const LARGEST_ZOOM = 8;
const isMac = /Mac/.test(navigator.platform);

type Picture = { marks: Mark[]; crop: Rect | null };
type History = { past: Picture[]; now: Picture; future: Picture[] };
type Writing = { id: number | null; at: Point; text: string; color: string; size: number };
type Gesture = { pointerId: number; start: Point; moved: boolean } & (
  | { kind: "draw" }
  | { kind: "move"; mark: Mark }
  | { kind: "resize"; mark: Mark; handle: string }
  | { kind: "erase"; gone: Set<number> }
  | { kind: "write" }
  | { kind: "crop"; from: Rect; handle: string }
);

function Icon({ path }: { path: string }) {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={path} />
    </svg>
  );
}

type Props = {
  /** The picture as a data address. */
  source: string;
  /** A photo from the chat, not a screenshot. The result is a JPEG then: as PNG it would be many times larger. */
  isPhoto: boolean;
  onClose: () => void;
  onRetake: () => void;
  onDone: (dataUrl: string) => void;
};

export function ScreenshotEditor({ source, isPhoto, onClose, onRetake, onDone }: Props) {
  useLanguage();
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [history, setHistory] = useState<History>({ past: [], now: { marks: [], crop: null }, future: [] });
  const [tool, setTool] = useState<Tool>("pen");
  const [draft, setDraft] = useState<Mark | null>(null);
  const [erased, setErased] = useState<Set<number> | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [writing, setWriting] = useState<Writing | null>(null);
  const [cropDraft, setCropDraft] = useState<Rect | null>(null);
  const [inkColor, setInkColor] = useState(COLORS[0]);
  const [highlightColor, setHighlightColor] = useState("#facc15");
  const [size, setSize] = useState(4);
  const [zoom, setZoom] = useState(1);
  const [room, setRoom] = useState({ width: 0, height: 0 });
  const [asking, setAsking] = useState<"close" | "retake" | null>(null);
  const [notice, setNotice] = useState("");

  const dialogRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const paperRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const gestureRef = useRef<Gesture | null>(null);
  const nextIdRef = useRef(1);
  /** What the last change was about, so that one pull on the slider is one step to undo. */
  const lastChangeRef = useRef("");

  const { marks, crop } = history.now;

  useEffect(() => {
    let gone = false;
    const loading = new Image();
    loading.onload = () => {
      if (!gone) setImage(loading);
    };
    loading.onerror = () => {
      if (!gone) setNotice(t("Could not load screenshot image."));
    };
    loading.src = source;
    dialogRef.current?.focus();
    return () => {
      gone = true;
    };
  }, [source]);

  useLayoutEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    // The outer size: scroll bars would change the inner one, and that again the picture.
    const measure = () => setRoom({ width: stage.offsetWidth, height: stage.offsetHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(stage);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 2600);
    return () => window.clearTimeout(timer);
  }, [notice]);

  // ---- How large the picture is shown ----

  const whole: Rect = useMemo(() => ({ x: 0, y: 0, width: image?.naturalWidth || 1, height: image?.naturalHeight || 1 }), [image]);
  const cropping = tool === "crop";
  const area = cropping ? whole : crop ?? whole;
  const fitOf = (rect: Rect) => {
    const edge = room.width < 768 ? 24 : 64;
    const fit = Math.min(Math.max(50, room.width - edge) / rect.width, Math.max(50, room.height - edge) / rect.height);
    // Sharp at its own size. A tiny piece of the screen is shown up to twice as large.
    const natural = 1 / (window.devicePixelRatio || 1);
    return Math.min(fit, Math.max(natural, Math.min(natural * 2, 420 / rect.width)));
  };
  const scale = fitOf(area) * (cropping ? 1 : zoom);
  /** One step of thickness, in pixels of the picture: a large photo needs thicker lines to look the same. */
  const unit = 1 / fitOf(whole);

  // The middle of what is visible stays in the middle.
  const middleRef = useRef({ x: 0.5, y: 0.5 });
  const zoomBy = useCallback((factor: number) => {
    const stage = stageRef.current;
    if (!stage) return;
    middleRef.current = { x: (stage.scrollLeft + stage.clientWidth / 2) / stage.scrollWidth, y: (stage.scrollTop + stage.clientHeight / 2) / stage.scrollHeight };
    setZoom((now) => Math.min(LARGEST_ZOOM, Math.max(1, now * factor)));
  }, []);
  useLayoutEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    stage.scrollLeft = middleRef.current.x * stage.scrollWidth - stage.clientWidth / 2;
    stage.scrollTop = middleRef.current.y * stage.scrollHeight - stage.clientHeight / 2;
  }, [zoom]);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const onWheel = (event: WheelEvent) => {
      // Two fingers on a trackpad arrive as a wheel with Ctrl.
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      zoomBy(Math.exp(-Math.max(-60, Math.min(60, event.deltaY)) * 0.008));
    };
    stage.addEventListener("wheel", onWheel, { passive: false });
    return () => stage.removeEventListener("wheel", onWheel);
  }, [zoomBy]);

  // A phone takes a quick stroke for scrolling, and then the next tap, on a tool perhaps, only for the end of it.
  // It also reports a mouse after a tap, which would take the cursor out of the text that the tap has just begun.
  useEffect(() => {
    const paper = paperRef.current;
    if (!paper) return;
    const keep = (event: Event) => {
      if (!(event.target instanceof HTMLTextAreaElement)) event.preventDefault();
    };
    paper.addEventListener("touchstart", keep, { passive: false });
    paper.addEventListener("mousedown", keep);
    return () => {
      paper.removeEventListener("touchstart", keep);
      paper.removeEventListener("mousedown", keep);
    };
  }, []);

  // ---- Drawing ----

  const shownMarks = useMemo(() => {
    let shown = erased ? marks.filter((mark) => !erased.has(mark.id)) : marks;
    if (writing?.id) shown = shown.filter((mark) => mark.id !== writing.id);
    if (!draft) return shown;
    return shown.some((mark) => mark.id === draft.id) ? shown.map((mark) => (mark.id === draft.id ? draft : mark)) : [...shown, draft];
  }, [marks, draft, erased, writing?.id]);

  useLayoutEffect(() => {
    if (image && canvasRef.current) drawPicture(canvasRef.current, image, shownMarks, area);
  }, [image, shownMarks, area]);

  // ---- Changes, and taking them back ----

  const change = (next: Partial<Picture>, about = "") => {
    const sameAgain = about !== "" && about === lastChangeRef.current;
    lastChangeRef.current = about;
    setHistory({ past: sameAgain ? history.past : [...history.past, history.now].slice(-100), now: { ...history.now, ...next }, future: [] });
  };

  const stepBack = () => {
    const before = history.past[history.past.length - 1];
    if (!before) return;
    lastChangeRef.current = "";
    setSelectedId(null);
    setHistory({ past: history.past.slice(0, -1), now: before, future: [history.now, ...history.future] });
  };

  const stepForward = () => {
    const [after, ...future] = history.future;
    if (!after) return;
    lastChangeRef.current = "";
    setSelectedId(null);
    setHistory({ past: [...history.past, history.now], now: after, future });
  };

  const undo = () => (writing ? setWriting(null) : cropping ? leaveCrop() : stepBack());
  const redo = () => {
    if (!writing && !cropping) stepForward();
  };

  /** Ends typing. Returns the marks, because the state only follows with the next picture. */
  const keepWriting = (): Mark[] => {
    if (!writing) return marks;
    setWriting(null);
    const text = writing.text.replace(/\s+$/, "");
    const before = marks.find((mark) => mark.id === writing.id);
    if (!text) {
      if (!before) return marks;
      const without = marks.filter((mark) => mark !== before);
      change({ marks: without });
      return without;
    }
    const mark: Mark = { kind: "text", id: before?.id ?? nextIdRef.current++, at: writing.at, text, color: writing.color, size: writing.size };
    const next = before ? marks.map((other) => (other === before ? mark : other)) : [...marks, mark];
    if (before && JSON.stringify(before) === JSON.stringify(mark)) return marks;
    change({ marks: next });
    setSelectedId(mark.id);
    return next;
  };

  const chooseTool = (next: Tool) => {
    keepWriting();
    setSelectedId(null);
    setTool(next);
    if (next === "crop") setCropDraft(crop ?? whole);
  };

  const leaveCrop = () => {
    setCropDraft(null);
    setTool("pen");
  };

  const applyCrop = () => {
    if (!cropDraft) return;
    const area = rectWithin({ x: Math.round(cropDraft.x), y: Math.round(cropDraft.y), width: Math.round(cropDraft.width), height: Math.round(cropDraft.height) }, whole);
    if (area.width < 1 || area.height < 1) return;
    const everything = area.width === whole.width && area.height === whole.height;
    const next = everything ? null : area;
    if (JSON.stringify(next) !== JSON.stringify(crop)) change({ crop: next });
    setZoom(1);
    leaveCrop();
  };

  const selected = marks.find((mark) => mark.id === selectedId) ?? null;
  const removeSelected = () => {
    if (!selected) return;
    change({ marks: marks.filter((mark) => mark !== selected) });
    setSelectedId(null);
  };

  const highlighting = selected ? selected.kind === "highlight" : tool === "highlight";
  const color = writing?.color ?? selected?.color ?? (highlighting ? highlightColor : inkColor);
  const shownSize = Math.min(LARGEST_SIZE, Math.max(SMALLEST_SIZE, Math.round(((writing ?? selected)?.size ?? size * unit) / unit)));

  const pickColor = (next: string) => {
    if (highlighting) setHighlightColor(next);
    else setInkColor(next);
    if (writing) setWriting({ ...writing, color: next });
    else if (selected) change({ marks: marks.map((mark) => (mark === selected ? { ...mark, color: next } : mark)) }, `color ${selected.id}`);
  };

  const pickSize = (next: number) => {
    setSize(next);
    if (writing) setWriting({ ...writing, size: next * unit });
    else if (selected) change({ marks: marks.map((mark) => (mark === selected ? { ...mark, size: next * unit } : mark)) }, `size ${selected.id}`);
  };

  // ---- Finger, pen and mouse ----

  const pointOf = (event: React.PointerEvent): Point => {
    const box = paperRef.current!.getBoundingClientRect();
    return { x: (event.clientX - box.left) / scale + area.x, y: (event.clientY - box.top) / scale + area.y };
  };
  const slackOf = (event: React.PointerEvent) => (event.pointerType === "mouse" ? 5 : 14) / scale;
  const markAt = (point: Point, slack: number) => [...marks].reverse().find((mark) => isOnMark(mark, point, slack));

  const eraseAt = (gone: Set<number>, point: Point, slack: number) => {
    const hit = marks.filter((mark) => !gone.has(mark.id) && isOnMark(mark, point, slack));
    if (!hit.length) return;
    hit.forEach((mark) => gone.add(mark.id));
    setErased(new Set(gone));
  };

  const startWriting = (mark: Mark) => {
    if (mark.kind !== "text") return;
    setSelectedId(null);
    setWriting({ id: mark.id, at: mark.at, text: mark.text, color: mark.color, size: mark.size });
  };

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || !image || gestureRef.current) return;
    if (writing) {
      // A press beside the text only ends typing.
      if (!(event.target instanceof HTMLTextAreaElement)) keepWriting();
      return;
    }
    const start = pointOf(event);
    const slack = slackOf(event);
    const handle = (event.target as HTMLElement).dataset.handle;
    const base = { pointerId: event.pointerId, start, moved: false };
    event.currentTarget.setPointerCapture(event.pointerId);

    if (cropping) {
      const from = cropDraft ?? whole;
      const inside = start.x > from.x && start.x < from.x + from.width && start.y > from.y && start.y < from.y + from.height;
      const untouched = from.width === whole.width && from.height === whole.height;
      gestureRef.current = { ...base, kind: "crop", from, handle: handle ?? (inside && !untouched ? "inside" : "new") };
      return;
    }
    if (handle && selected) {
      gestureRef.current = { ...base, kind: "resize", mark: selected, handle };
      return;
    }
    if (tool === "eraser") {
      const gone = new Set<number>();
      gestureRef.current = { ...base, kind: "erase", gone };
      eraseAt(gone, start, slack);
      return;
    }

    const hit = markAt(start, slack);
    // What was just drawn can be pushed into place without changing the tool.
    const grabbed = tool === "move" ? hit : tool === "text" && hit?.kind === "text" ? hit : selected && isOnMark(selected, start, slack) ? selected : undefined;
    setSelectedId(grabbed?.id ?? null);
    if (grabbed) {
      gestureRef.current = { ...base, kind: "move", mark: grabbed };
      return;
    }
    if (tool === "move") return;
    if (tool === "text") {
      gestureRef.current = { ...base, kind: "write" };
      return;
    }

    const mark = { id: nextIdRef.current++, color, size: size * unit };
    gestureRef.current = { ...base, kind: "draw" };
    if (tool === "pen" || tool === "highlight") setDraft({ ...mark, kind: tool, points: [start] });
    else if (tool === "arrow" || tool === "line") setDraft({ ...mark, kind: tool, from: start, to: start });
    else if (tool === "step") setDraft({ ...mark, kind: tool, at: start });
    else setDraft({ ...mark, kind: tool, rect: rectFrom(start, start) });
  };

  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const gesture = gestureRef.current;
    if (!gesture) {
      if (tool === "move" && event.pointerType === "mouse") event.currentTarget.style.cursor = markAt(pointOf(event), slackOf(event)) ? "move" : "";
      return;
    }
    if (gesture.pointerId !== event.pointerId) return;
    const point = pointOf(event);
    const dx = point.x - gesture.start.x;
    const dy = point.y - gesture.start.y;
    if (!gesture.moved && Math.hypot(dx, dy) * scale < 3) return;
    gesture.moved = true;

    if (gesture.kind === "erase") {
      eraseAt(gesture.gone, point, slackOf(event));
    } else if (gesture.kind === "move") {
      setDraft(moveMark(gesture.mark, dx, dy));
    } else if (gesture.kind === "resize") {
      const { mark, handle } = gesture;
      if (mark.kind === "arrow" || mark.kind === "line") {
        const [fixed, end] = handle === "from" ? (["to", "from"] as const) : (["from", "to"] as const);
        setDraft({ ...mark, [end]: event.shiftKey ? straighten(mark[fixed], point, false) : point });
      } else if (mark.kind === "rectangle" || mark.kind === "ellipse" || mark.kind === "hide") {
        setDraft({ ...mark, rect: resizeRect(mark.rect, handle as Side, dx, dy) });
      } else if (mark.kind === "text") {
        const box = boundsOf(mark);
        const factor = Math.max((box.width + dx) / box.width, (box.height + dy) / box.height);
        setDraft({ ...mark, size: Math.min(LARGEST_SIZE * unit, Math.max(SMALLEST_SIZE * unit, mark.size * factor)) });
      }
    } else if (gesture.kind === "crop") {
      const { from, handle } = gesture;
      if (handle === "new") {
        setCropDraft(rectWithin(rectFrom(gesture.start, event.shiftKey ? straighten(gesture.start, point, true) : point), whole));
      } else if (handle === "inside") {
        const x = Math.min(Math.max(from.x + dx, 0), whole.width - from.width);
        const y = Math.min(Math.max(from.y + dy, 0), whole.height - from.height);
        setCropDraft({ ...from, x, y });
      } else {
        setCropDraft(rectWithin(resizeRect(from, handle as Side, dx, dy), whole));
      }
    } else if (gesture.kind === "draw") {
      // A fast hand moves further than one step between two pictures.
      const passed = event.nativeEvent.getCoalescedEvents?.() ?? [];
      const box = paperRef.current!.getBoundingClientRect();
      const way = passed.length ? passed.map((one) => ({ x: (one.clientX - box.left) / scale + area.x, y: (one.clientY - box.top) / scale + area.y })) : [point];
      const shift = event.shiftKey;
      setDraft((mark) => {
        if (!mark) return mark;
        if (mark.kind === "pen" || mark.kind === "highlight") {
          return { ...mark, points: shift ? [mark.points[0], straighten(mark.points[0], point, false)] : [...mark.points, ...way] };
        }
        if (mark.kind === "arrow" || mark.kind === "line") return { ...mark, to: shift ? straighten(mark.from, point, false) : point };
        if (mark.kind === "step") return { ...mark, at: point };
        if (mark.kind === "text") return mark;
        return { ...mark, rect: rectFrom(gesture.start, shift ? straighten(gesture.start, point, true) : point) };
      });
    }
  };

  const onPointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    const gesture = gestureRef.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    gestureRef.current = null;
    setDraft(null);
    setErased(null);

    if (gesture.kind === "erase") {
      if (gesture.gone.size) change({ marks: marks.filter((mark) => !gesture.gone.has(mark.id)) });
    } else if (gesture.kind === "write") {
      const height = textHeight(size * unit) * TEXT_LINE_HEIGHT;
      setWriting({ id: null, at: { x: gesture.start.x, y: gesture.start.y - height / 2 }, text: "", color, size: size * unit });
    } else if (gesture.kind === "crop") {
      const tiny = !cropDraft || Math.min(cropDraft.width, cropDraft.height) * scale < 12;
      if (tiny) setCropDraft(gesture.from);
    } else if (gesture.kind === "move" && !gesture.moved) {
      if (tool === "text") startWriting(gesture.mark);
    } else if (draft) {
      const isNew = gesture.kind === "draw";
      const needsWay = draft.kind !== "pen" && draft.kind !== "highlight" && draft.kind !== "step";
      if (isNew && needsWay && !gesture.moved) return;
      change({ marks: isNew ? [...marks, draft] : marks.map((mark) => (mark.id === draft.id ? draft : mark)) });
      // Pen strokes follow each other, everything else is usually adjusted first.
      if (isNew && draft.kind !== "pen" && draft.kind !== "highlight") setSelectedId(draft.id);
    }
  };

  const onPointerCancel = () => {
    const gesture = gestureRef.current;
    gestureRef.current = null;
    setDraft(null);
    setErased(null);
    if (gesture?.kind === "crop") setCropDraft(gesture.from);
  };

  const onDoubleClick = (event: React.MouseEvent<HTMLDivElement>) => {
    if (writing || tool !== "move") return;
    const hit = markAt(pointOf(event as unknown as React.PointerEvent), 5 / scale);
    if (hit) startWriting(hit);
  };

  // ---- The finished picture ----

  const finished = () => {
    const canvas = document.createElement("canvas");
    if (image) drawPicture(canvas, image, keepWriting(), crop ?? whole);
    return canvas;
  };

  const copy = async () => {
    try {
      const canvas = finished();
      // Safari only allows it when the picture is promised at once.
      const picture = new Promise<Blob>((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("no picture"))), "image/png"));
      await navigator.clipboard.write([new ClipboardItem({ "image/png": picture })]);
      setNotice(t("Picture copied."));
    } catch (error) {
      console.warn("The picture could not be copied", error);
      setNotice(t("The picture could not be copied."));
    }
  };

  const fileType = isPhoto ? "image/jpeg" : "image/png";
  const save = () => {
    finished().toBlob(
      (blob) => {
        if (!blob) return;
        const link = document.createElement("a");
        link.href = URL.createObjectURL(blob);
        link.download = `${isPhoto ? "photo" : "screenshot"}-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.${isPhoto ? "jpg" : "png"}`;
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(link.href), 60000);
      },
      fileType,
      0.92
    );
  };

  const done = () => {
    if (image) onDone(finished().toDataURL(fileType, 0.88));
  };

  const leave = (how: "close" | "retake") => {
    if (history.past.length || writing?.text) setAsking(how);
    else if (how === "close") onClose();
    else onRetake();
  };

  const stepOut = () => {
    if (asking) setAsking(null);
    else if (writing) keepWriting();
    else if (cropping) leaveCrop();
    else if (selectedId) setSelectedId(null);
    else leave("close");
  };

  // Android's back button. Nothing lies outside, as the editor covers the whole window.
  usePressOutside(true, () => true, stepOut);

  const onKeyRef = useRef<(event: KeyboardEvent) => void>(() => undefined);
  onKeyRef.current = (event) => {
    if (event.isComposing) return;
    const command = event.ctrlKey || event.metaKey;
    const key = event.key.toLowerCase();
    const typing = event.target instanceof HTMLTextAreaElement;
    const act = (action: () => void) => {
      event.preventDefault();
      event.stopPropagation();
      action();
    };

    if (key === "escape") return act(stepOut);
    if (asking) return;
    if (key === "enter" && command) return act(done);
    if (typing) return;
    if (command && key === "z") return act(event.shiftKey ? redo : undo);
    if (command && key === "y") return act(redo);
    if (command && key === "c") return act(() => void copy());
    if (command && key === "s") return act(save);
    if (command && (key === "+" || key === "=")) return act(() => zoomBy(1.25));
    if (command && key === "-") return act(() => zoomBy(0.8));
    if (command && key === "0") return act(() => setZoom(1));
    if (command || event.altKey) return;
    if (key === "enter" && cropping) return act(applyCrop);
    if ((key === "delete" || key === "backspace") && selected) return act(removeSelected);
    const chosen = TOOLS.find((one) => one.key.toLowerCase() === key);
    if (chosen) act(() => chooseTool(chosen.id));
  };
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => onKeyRef.current(event);
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  // ---- What is on the screen ----

  const command = isMac ? "⌘" : "Ctrl+";
  const onScreen = (point: Point): React.CSSProperties => ({ left: (point.x - area.x) * scale, top: (point.y - area.y) * scale });
  const boxOnScreen = (rect: Rect): React.CSSProperties => ({ ...onScreen(rect), width: rect.width * scale, height: rect.height * scale });
  const framed = draft && draft.id === selectedId ? draft : selected;
  const frame = framed && boundsOf(framed);
  const handles: Array<[string, Point]> = !framed || !frame
    ? []
    : framed.kind === "arrow" || framed.kind === "line"
      ? [["from", framed.from], ["to", framed.to]]
      : framed.kind === "rectangle" || framed.kind === "ellipse" || framed.kind === "hide"
        ? SIDES.map((side) => [side, sidePoint(frame, side)])
        : framed.kind === "text"
          ? [["se", sidePoint(frame, "se")]]
          : [];
  const writingBox = writing && textBox(writing.text || " ", writing.size);
  const withColor = !(selected ? selected.kind === "hide" : tool === "hide");
  const withOptions = Boolean(selected) || (tool !== "move" && tool !== "eraser");
  const onMacDesktop = (window as unknown as { elelany?: { platform?: string } }).elelany?.platform === "darwin";
  // The buttons must not take the cursor out of a text that is being written.
  const keepFocus = (event: React.MouseEvent) => event.preventDefault();

  const button = (icon: keyof typeof ICONS, label: TextKey, onClick: () => void, { shortcut = "", disabled = false, className = "" } = {}) => (
    <button
      type="button"
      className={`shot-button ${className}`}
      title={shortcut ? `${t(label)} (${shortcut})` : t(label)}
      aria-label={t(label)}
      disabled={disabled}
      onMouseDown={keepFocus}
      onClick={onClick}
    >
      <Icon path={ICONS[icon]} />
    </button>
  );

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={isPhoto ? t("Draw on photo") : t("Screenshot editor")}
      tabIndex={-1}
      className="shot-editor"
      // The Mac app's window buttons float over the top of the page.
      style={onMacDesktop ? { paddingTop: 30 } : undefined}
    >
      <header className="shot-top">
        <div className="shot-group">
          {button("close", "Close", () => leave("close"), { shortcut: "Esc" })}
          <span className="shot-gap" />
          {button("undo", "Undo", undo, { shortcut: `${command}Z`, disabled: !history.past.length && !writing })}
          {button("redo", "Redo", redo, { shortcut: isMac ? "⇧⌘Z" : "Ctrl+Y", disabled: !history.future.length })}
        </div>

        <div className="shot-tools" role="toolbar" aria-label={t("Tools")}>
          {TOOLS.map(({ id, label, key, icon }) => (
            <button
              key={id}
              type="button"
              className="shot-button shot-tool"
              title={`${t(label)} (${key})`}
              aria-label={t(label)}
              aria-pressed={tool === id}
              onClick={() => (id === "crop" && cropping ? leaveCrop() : chooseTool(id))}
            >
              <Icon path={icon} />
            </button>
          ))}
        </div>

        <div className="shot-group shot-group-end">
          {isPhoto ? null : button("retake", "Retake", () => leave("retake"))}
          {isPhoneApp ? null : button("copy", "Copy picture", () => void copy(), { shortcut: `${command}C`, disabled: !image, className: "shot-computer" })}
          {isPhoneApp ? null : button("save", "Save picture", save, { shortcut: `${command}S`, disabled: !image, className: "shot-computer" })}
          <button type="button" className="shot-done" title={`${command}Enter`} disabled={!image} onClick={done}>
            <Icon path={ICONS.add} />
            {t("Add to message")}
          </button>
        </div>
      </header>

      <div className="shot-options">
        {cropping ? (
          <>
            <button type="button" className="shot-text-button" onClick={() => setCropDraft(whole)}>
              {t("Whole picture")}
            </button>
            <button type="button" className="shot-text-button" onClick={leaveCrop}>
              {t("Cancel")}
            </button>
            <button type="button" className="shot-text-button shot-apply" onClick={applyCrop}>
              {t("Apply crop")}
            </button>
          </>
        ) : withOptions ? (
          <>
            {withColor ? (
              <div className="shot-colors" role="group" aria-label={t("Color")}>
                {COLORS.map((one) => (
                  <button
                    key={one}
                    type="button"
                    className="shot-color"
                    style={{ "--shot-color": one } as React.CSSProperties}
                    aria-label={t("Paint color {color}", { color: one })}
                    aria-pressed={one === color}
                    onMouseDown={keepFocus}
                    onClick={() => pickColor(one)}
                  />
                ))}
                <label className="shot-color shot-own-color" title={t("Your own color")} data-chosen={!COLORS.includes(color) || undefined} style={COLORS.includes(color) ? undefined : ({ "--shot-color": color } as React.CSSProperties)}>
                  <input type="color" value={color} aria-label={t("Your own color")} onChange={(event) => pickColor(event.target.value)} />
                </label>
              </div>
            ) : null}
            <label className="shot-size" title={t("Size")}>
              <i style={{ width: 5, height: 5 }} />
              <input type="range" min={SMALLEST_SIZE} max={LARGEST_SIZE} step="1" value={shownSize} aria-label={t("Size")} onChange={(event) => pickSize(Number(event.target.value))} />
              <i style={{ width: 13, height: 13 }} />
            </label>
            {selected ? button("trash", "Delete", removeSelected, { shortcut: isMac ? "⌫" : "Del" }) : null}
          </>
        ) : (
          <span className="shot-hint">{tool === "eraser" ? t("Go over something you drew to remove it.") : t("Click something you drew to move or change it.")}</span>
        )}
        {cropping || !image ? null : (
          <div className="shot-zoom">
            <button type="button" aria-label={t("Zoom out")} title={t("Zoom out")} disabled={zoom <= 1} onClick={() => zoomBy(0.8)}>
              −
            </button>
            <button type="button" className="shot-percent" title={t("Fit to window")} onClick={() => setZoom(1)}>
              {Math.round(scale * (window.devicePixelRatio || 1) * 100)}%
            </button>
            <button type="button" aria-label={t("Zoom in")} title={t("Zoom in")} disabled={zoom >= LARGEST_ZOOM} onClick={() => zoomBy(1.25)}>
              +
            </button>
          </div>
        )}
      </div>

      <div className="shot-stage-frame">
        <div ref={stageRef} className="shot-stage" onPointerDown={(event) => event.target === event.currentTarget && (keepWriting(), setSelectedId(null))}>
          <div
            ref={paperRef}
            className="shot-paper"
            data-tool={tool}
            style={{ width: area.width * scale, height: area.height * scale, visibility: image ? "visible" : "hidden" }}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerCancel}
            onDoubleClick={onDoubleClick}
          >
            <canvas ref={canvasRef} />

            {cropping && cropDraft ? (
              <div className="shot-crop-clip">
                <div className="shot-crop" style={boxOnScreen(cropDraft)}>
                  <span className="shot-crop-size">
                    {Math.round(cropDraft.width)} × {Math.round(cropDraft.height)}
                  </span>
                </div>
              </div>
            ) : null}
            {cropping && cropDraft ? SIDES.map((side) => <i key={side} className="shot-handle shot-crop-handle" data-handle={side} style={onScreen(sidePoint(cropDraft, side))} />) : null}

            {frame && framed && !writing && framed.kind !== "arrow" && framed.kind !== "line" ? <div className="shot-frame" style={boxOnScreen(frame)} /> : null}
            {writing || cropping ? null : handles.map(([name, point]) => <i key={name} className="shot-handle" data-handle={name} style={onScreen(point)} />)}

            {writing && writingBox ? (
              <textarea
                autoFocus
                className="shot-writing"
                value={writing.text}
                rows={1}
                wrap="off"
                spellCheck={false}
                aria-label={t("Text")}
                onFocus={(event) => event.target.setSelectionRange(event.target.value.length, event.target.value.length)}
                onChange={(event) => setWriting({ ...writing, text: event.target.value })}
                style={{
                  ...onScreen(writing.at),
                  width: (writingBox.width + writing.size * 5) * scale + 20,
                  height: writingBox.height * scale + 12,
                  fontSize: textHeight(writing.size) * scale,
                  lineHeight: TEXT_LINE_HEIGHT,
                  color: writing.color,
                }}
              />
            ) : null}
          </div>
        </div>

        <div className="shot-notice" role="status">
          {notice}
        </div>
      </div>

      {asking ? (
        <div className="shot-ask">
          <div role="alertdialog" aria-label={t("Discard your changes?")}>
            <p>{t("Discard your changes?")}</p>
            <button type="button" className="shot-text-button" onClick={asking === "close" ? onClose : onRetake}>
              {t("Discard")}
            </button>
            <button type="button" autoFocus className="shot-text-button shot-apply" onClick={() => setAsking(null)}>
              {t("Keep editing")}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
