import { useRef, useState } from "react";
import { t } from "./language";

const SPEEDS = [1, 1.5, 2];

function clock(seconds: number): string {
  const whole = Number.isFinite(seconds) ? Math.floor(seconds) : 0;
  return `${String(Math.floor(whole / 60)).padStart(2, "0")}:${String(whole % 60).padStart(2, "0")}`;
}

function PlayIcon({ playing, size }: { playing: boolean; size: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="currentColor" aria-hidden="true">
      <path d={playing ? "M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" : "M7 4.5v15l12.5-7.5z"} />
    </svg>
  );
}

export function VideoPlayer({ url, onFail }: { url: string; onFail: () => void }) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [speed, setSpeed] = useState(1);

  const toggle = () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) void video.play().catch(() => undefined);
    else video.pause();
  };

  const changeSpeed = () => {
    const next = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length];
    setSpeed(next);
    if (videoRef.current) videoRef.current.playbackRate = next;
  };

  return (
    <div className="relative flex h-full max-w-full items-center justify-center">
      <video
        ref={videoRef}
        src={url}
        autoPlay
        playsInline
        onClick={toggle}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onTimeUpdate={(event) => setTime(event.currentTarget.currentTime)}
        onDurationChange={(event) => setDuration(event.currentTarget.duration)}
        onError={onFail}
        className="max-h-full max-w-full"
      />

      {!playing ? (
        <button
          type="button"
          aria-label={t("Play")}
          onClick={toggle}
          className="absolute left-1/2 top-1/2 flex h-[72px] w-[72px] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white/85 text-slate-600 shadow-lg"
        >
          <PlayIcon playing={false} size={36} />
        </button>
      ) : null}

      <div className="absolute bottom-3 left-1/2 flex w-[min(340px,calc(100vw-32px))] -translate-x-1/2 items-center gap-2 rounded-xl bg-white/80 px-2 text-[14px] tabular-nums text-slate-800 shadow backdrop-blur">
        <button type="button" aria-label={playing ? t("Pause") : t("Play")} onClick={toggle} className="flex h-11 w-9 shrink-0 items-center justify-center">
          <PlayIcon playing={playing} size={20} />
        </button>
        <span>{clock(time)}</span>
        <input
          type="range"
          aria-label={t("Position")}
          min={0}
          max={Number.isFinite(duration) && duration ? duration : 1}
          step={0.05}
          value={time}
          onChange={(event) => {
            const next = Number(event.target.value);
            setTime(next);
            if (videoRef.current) videoRef.current.currentTime = next;
          }}
          className="h-1 min-w-0 flex-1"
          style={{ accentColor: "rgb(var(--slate-700))" }}
        />
        <span>{clock(duration)}</span>
        <button type="button" title={t("Playback speed")} aria-label={t("Playback speed {speed}", { speed })} onClick={changeSpeed} className="h-11 w-10 shrink-0 text-slate-600">
          {speed}×
        </button>
      </div>
    </div>
  );
}
