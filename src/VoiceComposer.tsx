import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { createPortal } from "react-dom";
import { t } from "./language";
import { clock, pauseVoice } from "./voiceMessages";
import { LONGEST_SECONDS, startRecording, type VoiceRecorder, type VoiceRecording } from "./voiceRecorder";

// Recording, as in WhatsApp. Hold the microphone and talk, letting go sends. Pulled to the left it is thrown away,
// pulled up it goes on without the finger. A short tap, or a click, goes on by itself too.

const TAP_MS = 350;
const CANCEL_PX = 110;
const LOCK_PX = 70;

export function MicIcon({ size = 22 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.68" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 14.500a3.500 3.500 0 0 0 3.500-3.500V6.500a3.500 3.500 0 0 0-7 0V11a3.500 3.500 0 0 0 3.500 3.500zM5.500 11a6.500 6.500 0 0 0 13 0M12 17.500V21" />
    </svg>
  );
}

function Wave({ levels }: { levels: number[] }) {
  return (
    <div className="flex h-9 min-w-0 flex-1 items-center justify-end gap-[3px] overflow-hidden" aria-hidden="true">
      {levels.slice(-80).map((level, i, all) => (
        <span key={all.length - i} className="w-[3px] shrink-0 rounded-full bg-slate-400" style={{ height: 3 + level * 30 }} />
      ))}
    </div>
  );
}

export function VoiceComposer({
  place,
  className,
  onSend,
  onProblem,
}: {
  /** What the recording lies over: the whole message box. */
  place: () => HTMLElement | null;
  className: string;
  onSend: (recording: VoiceRecording) => void;
  onProblem: (text: string) => void;
}) {
  const [state, setState] = useState<"" | "held" | "locked" | "paused">("");
  const [pull, setPull] = useState({ x: 0, y: 0 });
  const [, tick] = useState(0);
  const recorderRef = useRef<VoiceRecorder | null>(null);
  /** What happened to the finger while the microphone was still being opened. */
  const wishRef = useRef<"" | "held" | "locked" | "cancel">("");
  const currentWish = useRef<symbol | null>(null);
  const bornAt = useRef(performance.now());
  const stopFollowing = useRef<() => void>(() => undefined);
  const onSendRef = useRef(onSend);
  onSendRef.current = onSend;

  const reset = () => {
    stopFollowing.current();
    recorderRef.current = null;
    wishRef.current = "";
    setPull({ x: 0, y: 0 });
    setState("");
  };
  const cancel = () => {
    wishRef.current = "cancel";
    recorderRef.current?.cancel();
    reset();
  };
  const send = async () => {
    const recorder = recorderRef.current;
    if (!recorder) return cancel();
    reset();
    const recording = await recorder.finish().catch((error) => {
      console.warn("The recording failed", error);
      return null;
    });
    if (recording) onSendRef.current(recording);
    else onProblem(t("The recording failed. Please try again."));
  };
  const lock = () => {
    stopFollowing.current();
    wishRef.current = "locked";
    setPull({ x: 0, y: 0 });
    setState("locked");
  };

  const begin = async (how: "held" | "locked") => {
    pauseVoice();
    onProblem("");
    wishRef.current = how;
    setState(how);
    const wish = Symbol();
    currentWish.current = wish;
    try {
      const recorder = await startRecording();
      // Thrown away, or the chat was left, before the microphone was there.
      if (currentWish.current !== wish || !wishRef.current) return recorder.cancel();
      recorderRef.current = recorder;
    } catch (error) {
      if (currentWish.current !== wish) return;
      reset();
      const name = (error as Error).name;
      onProblem(name === "NotAllowedError" || name === "SecurityError" ? t("Please allow the microphone for Elelany in the settings of your device.") : t("The microphone could not be opened."));
    }
  };

  useEffect(
    () => () => {
      currentWish.current = null;
      stopFollowing.current();
      recorderRef.current?.cancel();
    },
    []
  );

  const isOpen = state !== "";
  useEffect(() => {
    if (!isOpen) return;
    const timer = window.setInterval(() => {
      tick((count) => count + 1);
      if ((recorderRef.current?.seconds() || 0) >= LONGEST_SECONDS) recorderRef.current?.pause(), setState("paused");
    }, 80);
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      cancel();
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [isOpen]);

  const onPointerDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
    // The second tap of a double tap on "Send", which has just made way for the microphone.
    if (event.button || state || performance.now() - bornAt.current < 600) return;
    // The keyboard stays as it is.
    event.preventDefault();
    if (event.pointerType === "mouse") return void begin("locked");

    const { clientX, clientY, pointerId } = event;
    const pressedAt = performance.now();
    const onMove = (move: PointerEvent) => {
      if (move.pointerId !== pointerId) return;
      const x = Math.min(0, move.clientX - clientX);
      const y = Math.min(0, move.clientY - clientY);
      if (x < -CANCEL_PX) return cancel();
      if (y < -LOCK_PX && y < x) return lock();
      // One way at a time, as the finger began.
      setPull(-x > -y ? { x, y: 0 } : { x: 0, y });
    };
    const onEnd = (end: PointerEvent) => {
      if (end.pointerId !== pointerId) return;
      // The question whether the app may listen takes the finger away as well.
      if (end.type === "pointercancel" || performance.now() - pressedAt < TAP_MS || !recorderRef.current) return lock();
      void send();
    };
    stopFollowing.current = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onEnd);
      window.removeEventListener("pointercancel", onEnd);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onEnd);
    window.addEventListener("pointercancel", onEnd);
    navigator.vibrate?.(12);
    void begin("held");
  };

  const box = isOpen ? place() : null;
  const seconds = recorderRef.current?.seconds() || 0;
  const time = (
    <span className="flex shrink-0 items-center gap-2 text-[17px] tabular-nums text-slate-800" role="timer">
      <span className={`h-2.5 w-2.5 rounded-full bg-rose-500 ${state === "paused" ? "" : "animate-pulse"}`} />
      {clock(seconds)}
    </span>
  );
  const round = "flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition";

  return (
    <>
      <button
        type="button"
        aria-label={t("Record a voice message")}
        title={t("Record a voice message")}
        className={`touch-none select-none ${className}`}
        onPointerDown={onPointerDown}
        onContextMenu={(event) => event.preventDefault()}
        // A keyboard, or a screen reader, presses without a pointer.
        onClick={(event) => !event.detail && !state && void begin("locked")}
      >
        <MicIcon />
      </button>

      {box
        ? createPortal(
            <div data-recording={state} className="voice-recording absolute inset-0 z-30 flex select-none items-center gap-3 bg-white px-4 max-md:px-3 md:gap-4 md:px-6" style={{ paddingBottom: "var(--phone-bottom, 0px)" }}>
              {state === "held" ? (
                <>
                  {time}
                  <span className="flex-1 text-center text-[15px] text-slate-500" style={{ transform: `translateX(${pull.x * 0.6}px)`, opacity: 1 + pull.x / CANCEL_PX }}>
                    ‹ {t("Slide to cancel")}
                  </span>
                  <span className="relative w-12 shrink-0" style={{ transform: `translate(${pull.x}px, ${pull.y}px)` }}>
                    <span className="absolute right-[-10px] top-1/2 flex h-[76px] w-[76px] -translate-y-1/2 items-center justify-center rounded-full bg-[var(--accent-500)] text-white shadow-lg">
                      <MicIcon size={32} />
                    </span>
                  </span>
                  <span className="absolute bottom-[calc(100%+34px)] right-3 flex w-11 flex-col items-center gap-1 rounded-full bg-white py-3 text-slate-500 shadow-lg" style={{ opacity: 1 + pull.x / 40, transform: `translateY(${pull.y * 0.3}px)` }} aria-hidden="true">
                    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M6.500 11h11v9h-11zM8.500 11V8a3.500 3.500 0 0 1 7 0v3" /></svg>
                    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.200" strokeLinecap="round" strokeLinejoin="round"><path d="M6 15l6-6 6 6" /></svg>
                  </span>
                </>
              ) : (
                <>
                  <button type="button" aria-label={t("Delete recording")} title={t("Delete recording")} onClick={cancel} className={`${round} text-slate-500 hover:bg-shade/5`}>
                    <svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4.500 6.500h15M9.500 6.500V4h5v2.500M6.500 6.500l1 14h9l1-14M10 10.500v6M14 10.500v6" /></svg>
                  </button>
                  {time}
                  <Wave levels={recorderRef.current?.levels() || []} />
                  <button
                    type="button"
                    aria-label={state === "paused" ? t("Go on recording") : t("Pause")}
                    title={state === "paused" ? t("Go on recording") : t("Pause")}
                    disabled={!recorderRef.current || (state === "paused" && seconds >= LONGEST_SECONDS)}
                    onClick={() => {
                      if (state === "paused") recorderRef.current?.resume();
                      else recorderRef.current?.pause();
                      setState(state === "paused" ? "locked" : "paused");
                    }}
                    className={`${round} text-rose-500 hover:bg-shade/5 disabled:opacity-40`}
                  >
                    {state === "paused" ? <MicIcon size={24} /> : <svg viewBox="0 0 24 24" width="26" height="26" fill="currentColor" aria-hidden="true"><path d="M7 5h3.500v14H7zM13.500 5H17v14h-3.500z" /></svg>}
                  </button>
                  <button type="button" aria-label={t("Send voice message")} title={t("Send voice message")} disabled={seconds < 0.5} onClick={() => void send()} className={`${round} bg-[var(--accent-500)] text-white shadow disabled:opacity-50`}>
                    <svg viewBox="0 0 24 24" width="21" height="21" fill="currentColor" aria-hidden="true"><path d="M3.500 20.500 21.500 12 3.500 3.500l2.300 7L14 12l-8.200 1.500z" /></svg>
                  </button>
                </>
              )}
            </div>,
            box
          )
        : null}
    </>
  );
}
