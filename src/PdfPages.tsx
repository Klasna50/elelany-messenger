import { useEffect, useRef, useState } from "react";
import { getDocument, PDFWorker, type PDFDocumentLoadingTask, type PDFDocumentProxy, type RenderTask } from "pdfjs-dist/legacy/build/pdf.mjs";
import PdfWorkerThread from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?worker";
import { t } from "./language";

// Drawn with pdf.js because phones have no built-in way to show a PDF inside a
// page. Loaded only when someone opens a PDF (see AttachmentViewer).

const MAX_PAGE_WIDTH = 900;
// Phones refuse to draw canvases much larger than this.
const MAX_CANVAS_PIXELS = 8_000_000;

function PdfPage({ pdf, number, width, startRatio }: { pdf: PDFDocumentProxy; number: number; width: number; startRatio: number }) {
  const boxRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [near, setNear] = useState(false);
  const [ratio, setRatio] = useState(startRatio);

  // Only pages near the screen are drawn, so long documents stay light.
  useEffect(() => {
    if (!boxRef.current) return;
    const observer = new IntersectionObserver(([entry]) => setNear(entry.isIntersecting), { rootMargin: "800px 0px" });
    observer.observe(boxRef.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!near || !canvas) return;
    let cancelled = false;
    let task: RenderTask | null = null;

    void (async () => {
      try {
        const page = await pdf.getPage(number);
        if (cancelled) return;
        const base = page.getViewport({ scale: 1 });
        setRatio(base.height / base.width);
        const fit = width / base.width;
        const sharp = Math.min(fit * (window.devicePixelRatio || 1), Math.sqrt(MAX_CANVAS_PIXELS / (base.width * base.height)));
        const viewport = page.getViewport({ scale: sharp });
        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);
        const canvasContext = canvas.getContext("2d");
        if (!canvasContext) return;
        task = page.render({ canvasContext, viewport });
        await task.promise;
      } catch (error) {
        if (!cancelled) console.warn(`Could not draw page ${number}`, error);
      }
    })();

    return () => {
      cancelled = true;
      task?.cancel();
      // Gives the memory back when the page is far away.
      canvas.width = 0;
      canvas.height = 0;
    };
  }, [near, number, pdf, width]);

  return (
    <div ref={boxRef} className="always-light-colors mx-auto mb-3 bg-white shadow-md ring-1 ring-slate-200" style={{ width, height: width * ratio }}>
      <canvas ref={canvasRef} aria-label={t("Page {number}", { number })} role="img" className="block h-full w-full" />
    </div>
  );
}

export default function PdfPages({ url, zoom, onFail }: { url: string; zoom: number; onFail: () => void }) {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [firstRatio, setFirstRatio] = useState(1.414);
  const [available, setAvailable] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const thread = new PdfWorkerThread();
    const worker = new PDFWorker({ port: thread as unknown as null });
    let task: PDFDocumentLoadingTask | null = null;

    void (async () => {
      try {
        task = getDocument({ url, worker, isEvalSupported: false });
        const loaded = await task.promise;
        const size = (await loaded.getPage(1)).getViewport({ scale: 1 });
        if (cancelled) return;
        setFirstRatio(size.height / size.width);
        setPdf(loaded);
      } catch (error) {
        if (cancelled) return;
        console.warn("Could not open the PDF", error);
        onFail();
      }
    })();

    return () => {
      cancelled = true;
      setPdf(null);
      void Promise.resolve(task?.destroy())
        .catch(() => undefined)
        .finally(() => {
          worker.destroy();
          thread.terminate();
        });
    };
  }, [url]);

  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const observer = new ResizeObserver(() => setAvailable(scroller.clientWidth));
    observer.observe(scroller);
    return () => observer.disconnect();
  }, []);

  const width = Math.round(Math.min(MAX_PAGE_WIDTH, Math.max(0, available - 24)) * zoom);

  return (
    <div ref={scrollerRef} className="h-full w-full overflow-auto bg-slate-50 px-3 pt-3">
      {pdf && width ? (
        Array.from({ length: pdf.numPages }, (_, index) => (
          <PdfPage key={index} pdf={pdf} number={index + 1} width={width} startRatio={firstRatio} />
        ))
      ) : (
        <div className="grid h-full place-items-center text-[15px] text-slate-500">{t("Opening…")}</div>
      )}
    </div>
  );
}
