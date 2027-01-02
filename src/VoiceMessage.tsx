import type { PointerEvent, ReactNode } from "react";
import { t } from "./language";
import { clock, nextSpeed, playVoice, useVoicePlaying, useVoiceSpeed, type Voice } from "./voiceMessages";

/** What stands in the bubble of a voice message: play, the picture of its sound, its length, and the speed while it plays. */
export function VoiceMessage({ id, voice, avatar }: { id: string; voice: Voice; avatar: ReactNode }) {
  const { isPlaying, time, failed } = useVoicePlaying(id);
  const speed = useVoiceSpeed();
  const done = voice.seconds ? Math.min(1, time / voice.seconds) : 0;
  const bars = [...(voice.wave || "1".repeat(44))].map(Number);
  const isOpen = isPlaying || time > 0;

  const jump = (event: PointerEvent<HTMLElement>) => {
    const place = event.currentTarget.getBoundingClientRect();
    playVoice(id, voice, Math.max(0, Math.min(0.99, (event.clientX - place.left) / place.width)) * voice.seconds);
  };

  return (
    <div className="voice-message flex w-[min(290px,calc(80vw-84px))] select-none items-center gap-2" data-voice={isPlaying ? "playing" : "still"}>
      {isOpen ? (
        <button type="button" aria-label={t("Playback speed {speed}", { speed: `${speed}×` })} title={t("Playback speed")} onClick={nextSpeed} className="flex h-10 w-10 shrink-0 items-center justify-center">
          <span className="rounded-full bg-shade/50 px-2 py-0.5 text-[13px] font-bold text-white dark:text-slate-950">{speed}×</span>
        </button>
      ) : (
        <span className="relative shrink-0">
          {avatar}
          <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true" className="absolute -bottom-1 -right-1 text-[var(--accent-500)]" stroke="rgb(var(--surface))" strokeWidth="5" paintOrder="stroke">
            <path fill="currentColor" d="M12 15a4 4 0 0 0 4-4V6a4 4 0 0 0-8 0v5a4 4 0 0 0 4 4zM5 11a7 7 0 0 0 6 6.900V22h2v-4.100A7 7 0 0 0 19 11h-2a5 5 0 0 1-10 0z" />
          </svg>
        </span>
      )}
      <button
        type="button"
        data-voice-play
        aria-label={isPlaying ? t("Pause") : t("Play voice message")}
        onClick={() => playVoice(id, voice)}
        className="flex h-10 w-9 shrink-0 items-center justify-center text-slate-600"
      >
        <svg viewBox="0 0 24 24" width="28" height="28" fill="currentColor" aria-hidden="true">
          <path d={isPlaying ? "M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" : "M7 4.5v15l12.5-7.5z"} />
        </svg>
      </button>
      <div className="min-w-0 flex-1">
        <div role="slider" aria-label={t("Voice message")} aria-valuemin={0} aria-valuemax={Math.round(voice.seconds)} aria-valuenow={Math.round(time)} className="relative flex h-8 cursor-pointer items-center gap-[2px]" onPointerUp={jump}>
          {bars.map((bar, i) => (
            <span key={i} className={`min-w-0 flex-1 rounded-full ${i / bars.length < done ? "bg-[var(--accent-500)]" : "bg-slate-400/70"}`} style={{ height: 3 + bar * 2.4 }} />
          ))}
          <span className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[var(--accent-500)] shadow-sm" style={{ left: `${done * 100}%` }} />
        </div>
        <div className="h-[14px] text-[12px] leading-none text-slate-500">{failed ? t("This could not be played.") : clock(isOpen ? time : voice.seconds)}</div>
      </div>
    </div>
  );
}
