import { useEffect, useReducer, type RefObject } from "react";
import { attachmentKind, storedFileUrl } from "./attachmentItems";
import { openFilesIn, openFileUrl } from "./chatFiles";

// The picture that a video shows in the chat. The sender's device takes it from the video and sends it along,
// as "data-video-..." on the usual file card. Older versions do not know these and show the card.
// For videos that were sent without one, the device that shows the chat takes the picture itself.

export type VideoPreview = {
  /** A picture that belongs to this device alone. */
  picture: Blob;
  width: number;
  height: number;
  /** 0 if the video does not say. */
  seconds: number;
};

/** Longest side of a video in the chat, in pixels, like a photo's. */
const SHOWN_SIDE = 320;
/** The picture is twice as large, for sharp screens. */
const PICTURE_SIDE = SHOWN_SIDE * 2;
const LONGEST_WAIT_MS = 10_000;

export function shownSize(width: number, height: number): { width: number; height: number } {
  const scale = SHOWN_SIDE / Math.max(width, height);
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

function clock(seconds: number): string {
  const whole = Math.max(1, Math.round(seconds));
  const minutes = Math.floor(whole / 60);
  const twoDigits = (value: number) => String(value).padStart(2, "0");
  return minutes < 60
    ? `${minutes}:${twoDigits(whole % 60)}`
    : `${Math.floor(minutes / 60)}:${twoDigits(minutes % 60)}:${twoDigits(whole % 60)}`;
}

/** Takes a picture from near the start of a video. Null when this device cannot play it. */
export async function takeVideoPreview(url: string): Promise<VideoPreview | null> {
  const video = document.createElement("video");
  video.crossOrigin = "anonymous";
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";

  let nudge = 0;
  let giveUp = 0;
  const happened = (name: string) => new Promise<void>((done) => video.addEventListener(name, () => done(), { once: true }));
  const failed = new Promise<never>((_, fail) => {
    video.addEventListener("error", () => fail(new Error("This device cannot play the video.")), { once: true });
    giveUp = window.setTimeout(() => fail(new Error("The video took too long.")), LONGEST_WAIT_MS);
  });

  try {
    const loaded = happened("loadeddata");
    video.src = url;
    // An iPhone that saves power loads nothing until a video is played. Playing always, and then pausing
    // and moving at once, is too much for Safari's engine: it gave up on some videos.
    nudge = window.setTimeout(() => void video.play().catch(() => undefined), 1500);
    await Promise.race([loaded, failed]);
    window.clearTimeout(nudge);
    video.pause();

    const { videoWidth: width, videoHeight: height } = video;
    if (!width || !height) return null;
    const scale = Math.min(1, PICTURE_SIDE / Math.max(width, height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const draw = () => canvas.getContext("2d")?.drawImage(video, 0, 0, canvas.width, canvas.height);
    draw();

    // Many videos begin with a black picture, so a later one is better. If there is none, the first has to do.
    const seconds = Number.isFinite(video.duration) ? video.duration : 0;
    const there = happened("seeked");
    video.currentTime = seconds ? Math.min(1, seconds / 4) : 0.1;
    await Promise.race([there, failed]).then(draw, () => undefined);

    const picture = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.8));
    return picture && { picture, width, height, seconds };
  } catch (error) {
    console.warn("No preview for this video", error);
    return null;
  } finally {
    window.clearTimeout(nudge);
    window.clearTimeout(giveUp);
    video.removeAttribute("src");
    video.load();
  }
}

/** What the file card of a video carries for its preview. */
export function videoPreviewAttributes(preview: VideoPreview, pictureUrl: string): Record<string, string> {
  return {
    "data-video-poster": pictureUrl,
    "data-video-size": `${preview.width}x${preview.height}`,
    "data-video-seconds": preview.seconds.toFixed(1),
  };
}

// Previews this device took itself, by the video's address. Null: it cannot be done.
const taken = new Map<string, { poster: string; seconds: number } | null>();

/** Turns the file card of a video into its preview. The result must still be cleaned. */
export function showVideoPreview(card: Element, name: string): void {
  if (attachmentKind(name) !== "video") return;
  const own = taken.get(storedFileUrl(card.getAttribute("href") || ""));
  const poster = card.getAttribute("data-video-poster") || own?.poster || "";
  const [, width, height] = /^(\d{1,5})x(\d{1,5})$/.exec(card.getAttribute("data-video-size") || "") || [];
  const seconds = Number(card.getAttribute("data-video-seconds")) || own?.seconds || 0;
  const known = Number(width) > 0 && Number(height) > 0;
  const size = known ? shownSize(Number(width), Number(height)) : { width: 280, height: 210 };

  card.setAttribute("data-video-label", seconds > 0 ? clock(seconds) : name);
  card.setAttribute("style", `width:${size.width}px;`);
  const picture = document.createElement("img");
  if (poster) picture.setAttribute("src", poster);
  picture.setAttribute("alt", poster ? name : "");
  picture.setAttribute("width", String(size.width));
  picture.setAttribute("height", String(size.height));
  // Without a size from the sender the box stays as it is, or the chat would jump once the picture is there.
  if (!known) picture.setAttribute("style", `height:${size.height}px;`);
  card.replaceChildren(picture);
}

function videoWithoutPreview(html: string): string {
  if (!html.includes('data-attachment="file"') || html.includes("data-video-poster=")) return "";
  const template = document.createElement("template");
  template.innerHTML = html;
  const card = template.content.querySelector('a[data-attachment="file"][download]');
  if (!card || attachmentKind(card.getAttribute("download") || "") !== "video") return "";
  return storedFileUrl(card.getAttribute("href") || "");
}

// One after the other, so that a chat full of videos does not load them all at once.
let queue: Promise<void> = Promise.resolve();
const waiting = new Map<string, Promise<void>>();

function takeOnce(url: string): Promise<void> {
  const known = waiting.get(url);
  if (known) return known;
  queue = queue.then(async () => {
    await openFilesIn([`<a href="${url}"></a>`]);
    const preview = await takeVideoPreview(openFileUrl(url));
    const poster = preview && (await new Promise<string>((done) => {
      const reader = new FileReader();
      reader.onload = () => done(String(reader.result));
      reader.onerror = () => done("");
      reader.readAsDataURL(preview.picture);
    }));
    taken.set(url, preview && poster ? { poster, seconds: preview.seconds } : null);
  });
  waiting.set(url, queue);
  return queue;
}

/** Gets a preview for a video that was sent without one, once it is nearly in sight. The number changes when it is there. */
export function useMissingVideoPreview(html: string, place: RefObject<HTMLElement>): number {
  const [version, arrived] = useReducer((count: number) => count + 1, 0);

  useEffect(() => {
    const url = videoWithoutPreview(html);
    if (!url || taken.has(url) || !place.current) return;
    let gone = false;
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      void takeOnce(url).then(() => {
        if (!gone) arrived();
      });
    }, { rootMargin: "300px" });
    observer.observe(place.current);
    return () => {
      gone = true;
      observer.disconnect();
    };
  }, [html]);

  return version;
}
