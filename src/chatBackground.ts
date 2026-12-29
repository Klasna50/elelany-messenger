import { useCallback, useLayoutEffect, useRef, useSyncExternalStore } from "react";
import { useDark } from "./appearance";
import { darkTint } from "./darkColors";
import { drawingImage, type Drawing } from "./chatDoodles";
import type { TextKey } from "./language";
import { ownCopy, shrinkImage } from "./shrinkImage";

// What lies behind the messages: nothing, one of the app's own drawings, or a photo of one's own.
// Like the theme it belongs to the device. The photo never leaves it.

export type BackgroundId = "none" | "photo" | Drawing;

export const DRAWINGS: Array<{ id: Drawing; label: TextKey }> = [
  { id: "chat", label: "Chit-chat" },
  { id: "koalas", label: "Koalas" },
  { id: "flowers", label: "Flowers" },
  { id: "sea", label: "Sea" },
  { id: "space", label: "Space" },
  { id: "sweets", label: "Sweets" },
  { id: "confetti", label: "Confetti" },
  { id: "hills", label: "Hills" },
  { id: "mountains", label: "Mountains" },
  { id: "aurora", label: "Aurora" },
];

export type BackgroundColor = "theme" | "sand" | "peach" | "rose" | "lavender" | "sky" | "mint" | "gray";

export const BACKGROUND_COLORS: Array<{ id: BackgroundColor; label: TextKey; color: string }> = [
  { id: "theme", label: "Theme color", color: "" },
  { id: "sand", label: "Sand", color: "#f1e6d3" },
  { id: "peach", label: "Peach", color: "#fbe0d0" },
  { id: "rose", label: "Rose", color: "#f8dde4" },
  { id: "lavender", label: "Lavender", color: "#e5dff5" },
  { id: "sky", label: "Sky", color: "#d6e8f6" },
  { id: "mint", label: "Mint", color: "#d5eee1" },
  { id: "gray", label: "Gray", color: "#e1e4e8" },
];

type Photo = { url: string; width: number; height: number };

export type ChatBackground = {
  id: BackgroundId;
  color: BackgroundColor;
  /** How much of the photo is covered, in percent, so that messages stay easy to read. */
  fade: number;
  photo: Photo | null;
};

export const MAX_FADE = 80;
const SAVED = "elelany-chat-background";
const listeners = new Set<() => void>();

let current: ChatBackground = { id: "none", color: "theme", fade: 20, photo: null };

function change(next: Partial<ChatBackground>): void {
  current = { ...current, ...next };
  listeners.forEach((listener) => listener());
}

export function setChatBackground(next: Partial<Pick<ChatBackground, "id" | "color" | "fade">>): void {
  change(next);
  const { id, color, fade } = current;
  try {
    window.localStorage.setItem(SAVED, JSON.stringify({ id, color, fade }));
  } catch {
    // Without storage it lasts until the app is closed.
  }
}

/** The photo is too large for localStorage. */
function photoStore<T>(mode: IDBTransactionMode, ask: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const opening = window.indexedDB.open("elelany-chat-background", 1);
    opening.onupgradeneeded = () => opening.result.createObjectStore("photo");
    opening.onerror = () => reject(opening.error);
    opening.onsuccess = () => {
      const database = opening.result;
      const transaction = database.transaction("photo", mode);
      const request = ask(transaction.objectStore("photo"));
      transaction.oncomplete = () => {
        database.close();
        resolve(request.result);
      };
      transaction.onabort = () => {
        database.close();
        reject(transaction.error);
      };
    };
  });
}

/** Fails for what is no picture, or one that this browser cannot show. */
async function openPhoto(file: Blob): Promise<Photo> {
  const url = URL.createObjectURL(file);
  const image = new Image();
  image.src = url;
  try {
    await image.decode();
    return { url, width: image.naturalWidth, height: image.naturalHeight };
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  }
}

export async function chooseOwnPhoto(file: File): Promise<void> {
  const small = await shrinkImage(await ownCopy(file), { maxSide: 2048, types: ["image/jpeg", "image/png", "image/webp"], minBytes: 0 });
  const photo = await openPhoto(small);
  const before = current.photo;
  change({ photo });
  setChatBackground({ id: "photo" });
  if (before) URL.revokeObjectURL(before.url);
  try {
    // As bytes: older iPhones cannot keep a file as it is.
    const data = { type: small.type, bytes: await small.arrayBuffer() };
    await photoStore("readwrite", (store) => store.put(data, "photo"));
  } catch (error) {
    console.warn("The background photo lasts only until the app is closed", error);
  }
}

export function removeOwnPhoto(): void {
  const before = current.photo;
  change({ photo: null });
  setChatBackground({ id: "none" });
  if (before) URL.revokeObjectURL(before.url);
  void photoStore("readwrite", (store) => store.delete("photo")).catch(() => undefined);
}

export async function startChatBackground(): Promise<void> {
  try {
    const saved = JSON.parse(window.localStorage.getItem(SAVED) || "{}") as Partial<ChatBackground>;
    if (saved.id === "photo" || DRAWINGS.some(({ id }) => id === saved.id)) change({ id: saved.id });
    if (BACKGROUND_COLORS.some(({ id }) => id === saved.color)) change({ color: saved.color });
    if (typeof saved.fade === "number" && saved.fade >= 0 && saved.fade <= MAX_FADE) change({ fade: saved.fade });
  } catch {
    // no storage
  }
  try {
    // Also when a drawing is chosen: the settings offer the photo again.
    const data = await photoStore<{ type: string; bytes: ArrayBuffer } | undefined>("readonly", (store) => store.get("photo"));
    if (data && !current.photo) change({ photo: await openPhoto(new Blob([data.bytes], { type: data.type })) });
  } catch (error) {
    console.warn("The background photo could not be read", error);
  }
}

export const useChatBackground = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    () => current
  );

const surface = (share: number) => `rgb(var(--surface) / ${share})`;

/** What a drawing lies on. */
export function groundColor(color: BackgroundColor, dark: boolean): string {
  if (color === "theme") return dark ? "color-mix(in srgb, var(--accent-50) 30%, rgb(var(--surface)))" : "color-mix(in srgb, var(--accent-100) 70%, rgb(var(--surface)))";
  const light = BACKGROUND_COLORS.find(({ id }) => id === color)!.color;
  return dark ? darkTint(light, 0.17) : light;
}

/** The CSS background for a room of this size, or null for none. `scale` makes the drawings smaller, for the settings. */
export function backgroundCss({ id, color, fade, photo }: ChatBackground, dark: boolean, width: number, height: number, scale = 1): string | null {
  if (id === "none") return null;
  if (id === "photo") {
    if (!photo) return null;
    const size = Math.max(width / photo.width, height / photo.height);
    const [wide, high] = [photo.width * size, photo.height * size];
    const cover = surface(fade / 100);
    return `linear-gradient(${cover}, ${cover}), url("${photo.url}") ${(width - wide) / 2}px ${(height - high) / 2}px / ${wide}px ${high}px no-repeat, ${surface(1)}`;
  }
  const { image, tile } = drawingImage(id, dark);
  const size = tile ? `${tile * scale}px ${tile * scale}px` : `${width}px ${height}px no-repeat`;
  return `${image} 0 0 / ${size}, ${groundColor(color, dark)}`;
}

/**
 * Draws the background on the list of messages. It is made for the tallest the list has been at this width:
 * a keyboard or a growing message box then only covers a part of it, and nothing behind the chat moves.
 */
export function useBackgroundOf(list: { current: HTMLElement | null }): (node: HTMLElement | null) => void {
  const background = useChatBackground();
  const dark = useDark();
  const watching = useRef<ResizeObserver | null>(null);
  const room = useRef({ width: 0, height: 0 });
  const chosen = useRef({ background, dark });

  const draw = (node: HTMLElement) => {
    const { width, height } = room.current;
    const css = width ? backgroundCss(chosen.current.background, chosen.current.dark, width, height) : null;
    if (css) node.style.setProperty("--chat-background", css);
    else node.style.removeProperty("--chat-background");
    node.toggleAttribute("data-chat-background", Boolean(css));
  };

  useLayoutEffect(() => {
    chosen.current = { background, dark };
    if (list.current) draw(list.current);
  }, [background, dark]);

  return useCallback((node: HTMLElement | null) => {
    list.current = node;
    watching.current?.disconnect();
    if (!node) return;
    draw(node);
    watching.current = new ResizeObserver(() => {
      const { clientWidth: width, clientHeight: height } = node;
      if (!width || !height || (width === room.current.width && height <= room.current.height)) return;
      room.current = { width, height };
      draw(node);
    });
    watching.current.observe(node);
  }, []);
}
