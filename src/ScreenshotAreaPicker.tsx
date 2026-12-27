import { useEffect, useRef, useState } from "react";
import { t } from "./language";
import { rectFrom, rectWithin, type Point, type Rect } from "./screenshotMarks";
import "./screenshotEditor.css";

/** In a browser: choosing a part of the captured screen. The desktop app does this right on the screen (electron/snip.html). */
export function ScreenshotAreaPicker({ source, onPick, onCancel }: { source: string; onPick: (dataUrl: string) => void; onCancel: () => void }) {
  const imageRef = useRef<HTMLImageElement | null>(null);
  const startRef = useRef<Point | null>(null);
  const [rect, setRect] = useState<Rect | null>(null);

  const pointOf = (event: React.PointerEvent): Point => {
    const box = imageRef.current!.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  };
  const inImage = (area: Rect) => rectWithin(area, { x: 0, y: 0, width: imageRef.current!.clientWidth, height: imageRef.current!.clientHeight });

  const pick = (area: Rect) => {
    const image = imageRef.current;
    if (!image?.naturalWidth) return;
    const scale = image.naturalWidth / image.clientWidth;
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(area.width * scale));
    canvas.height = Math.max(1, Math.round(area.height * scale));
    canvas.getContext("2d")?.drawImage(image, Math.round(area.x * scale), Math.round(area.y * scale), canvas.width, canvas.height, 0, 0, canvas.width, canvas.height);
    onPick(canvas.toDataURL("image/png"));
  };
  const pickAll = () => pick(inImage({ x: 0, y: 0, width: Infinity, height: Infinity }));

  const onKeyRef = useRef<(event: KeyboardEvent) => void>(() => undefined);
  onKeyRef.current = (event) => {
    if (event.key !== "Escape" && event.key !== "Enter") return;
    event.preventDefault();
    event.stopPropagation();
    if (event.key === "Escape") onCancel();
    else pickAll();
  };
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => onKeyRef.current(event);
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  return (
    <div className="shot-editor shot-picker" role="dialog" aria-modal="true" aria-label={t("Drag to select an area")}>
      <div className="shot-picker-bar">
        <span>{t("Drag to select an area")}</span>
        <button type="button" className="shot-text-button" title="Enter" onClick={pickAll}>
          {t("Whole screen")}
        </button>
        <button type="button" className="shot-text-button" title="Esc" onClick={onCancel}>
          {t("Cancel")}
        </button>
      </div>
      <div className="shot-picker-stage">
        <div
          className="shot-paper"
          onPointerDown={(event) => {
            if (event.button !== 0) return;
            event.currentTarget.setPointerCapture(event.pointerId);
            startRef.current = pointOf(event);
          }}
          onPointerMove={(event) => {
            if (startRef.current) setRect(inImage(rectFrom(startRef.current, pointOf(event))));
          }}
          onPointerUp={(event) => {
            if (!startRef.current) return;
            const area = inImage(rectFrom(startRef.current, pointOf(event)));
            startRef.current = null;
            setRect(null);
            if (area.width >= 10 && area.height >= 10) pick(area);
          }}
          onPointerCancel={() => {
            startRef.current = null;
            setRect(null);
          }}
        >
          <img ref={imageRef} src={source} alt={t("Captured screen preview")} draggable={false} />
          {rect ? (
            <div className="shot-crop-clip">
              <div className="shot-crop shot-picked" style={{ left: rect.x, top: rect.y, width: rect.width, height: rect.height }}>
                <span className="shot-crop-size">
                  {Math.round(rect.width)} × {Math.round(rect.height)}
                </span>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
