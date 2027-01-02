import { useSyncExternalStore } from "react";

// A voice message is saved as a file card with two more marks, so that versions of the app from before it show a
// sound file, which they can play.

export type Voice = { url: string; seconds: number; wave: string; isForwarded: boolean };

export const voiceAttributes = (seconds: number, wave: string) => ({ "data-voice-seconds": String(Math.max(1, Math.round(seconds))), "data-voice-wave": wave });

export const isVoice = (html: string) => html.includes("data-voice-seconds=");

export function readVoice(html: string): Voice | null {
  if (!isVoice(html)) return null;
  const template = document.createElement("template");
  template.innerHTML = html;
  const card = template.content.querySelector('a[data-attachment="file"][data-voice-seconds]');
  const url = card?.getAttribute("href") || "";
  if (!card || !/^(https|blob|data):/.test(url)) return null;
  return {
    url,
    seconds: Math.min(3600, Math.max(0, Number(card.getAttribute("data-voice-seconds")) || 0)),
    wave: (card.getAttribute("data-voice-wave") || "").replace(/\D/g, "").slice(0, 60),
    isForwarded: Boolean(template.content.querySelector("[data-forwarded-message]")),
  };
}

export function clock(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

// ---- Playing. One at a time in the whole app, and it goes on when the chat is scrolled.

type Playing = { id: string; isPlaying: boolean; time: number; failed: boolean };
const SPEEDS = [1, 1.5, 2];
const NOTHING: Playing = { id: "", isPlaying: false, time: 0, failed: false };

let sound: HTMLAudioElement | null = null;
let now = NOTHING;
let speed = 1;
const listeners = new Set<() => void>();
const tell = (change: Partial<Playing>) => {
  now = { ...now, ...change };
  listeners.forEach((listener) => listener());
};
const listen = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** How this message is being played. The others stay as they are while one plays. */
export const useVoicePlaying = (id: string) => useSyncExternalStore(listen, () => (now.id === id ? now : NOTHING));
export const useVoiceSpeed = () => useSyncExternalStore(listen, () => speed);

let frame = 0;
function follow() {
  cancelAnimationFrame(frame);
  if (!sound || sound.paused) return;
  tell({ time: sound.currentTime });
  frame = requestAnimationFrame(follow);
}

export function stopVoice() {
  cancelAnimationFrame(frame);
  sound?.pause();
  sound = null;
  tell(NOTHING);
}

export const pauseVoice = () => sound?.pause();

/** Plays on or pauses. `from` is where to begin, in seconds. */
export function playVoice(id: string, voice: Voice, from?: number) {
  if (now.id === id && sound && !now.failed) {
    if (from !== undefined) {
      sound.currentTime = from;
      tell({ time: from });
    } else if (sound.paused) void sound.play().catch(() => tell({ isPlaying: false }));
    else sound.pause();
    return;
  }

  stopVoice();
  const audio = new Audio(voice.url);
  sound = audio;
  audio.playbackRate = audio.defaultPlaybackRate = speed;
  now = { id, isPlaying: true, time: from || 0, failed: false };
  tell({});
  const isCurrent = () => sound === audio;
  if (from) audio.addEventListener("loadedmetadata", () => (audio.currentTime = from), { once: true });
  audio.onplay = () => {
    if (!isCurrent()) return;
    tell({ isPlaying: true });
    follow();
  };
  audio.onpause = () => isCurrent() && tell({ isPlaying: false, time: audio.currentTime });
  audio.onerror = () => isCurrent() && tell({ isPlaying: false, failed: true });
  audio.onended = () => {
    if (!isCurrent()) return;
    stopVoice();
    playNext(id);
  };
  audio.play().catch((error) => {
    console.warn("The voice message could not be played", error);
    if (isCurrent() && error.name !== "AbortError") tell({ isPlaying: false, failed: error.name === "NotSupportedError" });
  });
}

/** Voice messages that follow one another are played one after the other, as in WhatsApp. */
function playNext(id: string) {
  const messages = [...document.querySelectorAll<HTMLElement>("[data-message-id]")];
  const next = messages[messages.findIndex((message) => message.dataset.messageId === id) + 1];
  next?.querySelector<HTMLButtonElement>("[data-voice-play]")?.click();
}

export function nextSpeed() {
  speed = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length];
  if (sound) sound.playbackRate = sound.defaultPlaybackRate = speed;
  listeners.forEach((listener) => listener());
}
