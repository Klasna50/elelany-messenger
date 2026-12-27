import { useSyncExternalStore } from "react";

// The language of the app's own words. What people write is never translated.
//
// The English words stand in the code and are the keys: t("Sign out"). The other
// languages are in src/languages/, one file each, loaded only when chosen. New
// words go into every one of them; `npm run build` stops if one is missing.

export type TextKey = keyof typeof import("./languages/de").default;
export type Words = Record<TextKey, string>;

const LOADERS = {
  de: () => import("./languages/de"),
  nl: () => import("./languages/nl"),
  tr: () => import("./languages/tr"),
  es: () => import("./languages/es"),
  it: () => import("./languages/it"),
  ko: () => import("./languages/ko"),
  ja: () => import("./languages/ja"),
  zh: () => import("./languages/zh"),
};

export type Language = "en" | keyof typeof LOADERS;

/** Each under its own name, so that everybody finds theirs. `code` is what browsers call it. */
export const LANGUAGES: Array<{ id: Language; name: string; code: string }> = [
  { id: "en", name: "English", code: "en" },
  { id: "de", name: "Deutsch", code: "de" },
  { id: "nl", name: "Nederlands", code: "nl" },
  { id: "tr", name: "Türkçe", code: "tr" },
  { id: "es", name: "Español", code: "es" },
  { id: "it", name: "Italiano", code: "it" },
  { id: "ko", name: "한국어", code: "ko" },
  { id: "ja", name: "日本語", code: "ja" },
  { id: "zh", name: "简体中文", code: "zh-Hans" },
];

const LANGUAGE_KEY = "elelany-language";

let current: Language = "en";
let words: Partial<Words> = {};
let wanted: Language = "en";
const listeners = new Set<() => void>();

type Values = Record<string, string | number>;

/** The app's words in the chosen language. {name} in them is filled in from `values`. */
export function t(text: TextKey, values?: Values): string {
  const translated = words[text] || text;
  return values ? translated.replace(/\{(\w+)\}/g, (gap, name) => String(values[name] ?? gap)) : translated;
}

/** For words that may come from somewhere else, such as an error of the server. Unknown ones stay as they are. */
export const tAny = (text: string): string => (Object.prototype.hasOwnProperty.call(words, text) && words[text as TextKey]) || text;

/** For dates. English ones stay the way they always were. */
export const dateLocale = () => (current === "en" ? "en-GB" : LANGUAGES.find(({ id }) => id === current)!.code);

/** 27.12.2026, and the other way round where the year comes first. */
export function dateText(date: Date): string {
  const parts = [String(date.getDate()).padStart(2, "0"), String(date.getMonth() + 1).padStart(2, "0"), String(date.getFullYear())];
  return (current === "ko" || current === "ja" || current === "zh" ? parts.reverse() : parts).join(".");
}

export const membersText = (count: number) => (count === 1 ? t("1 member") : t("{count} members", { count }));

/** Whoever uses this is drawn again, with everything inside, when another language is chosen. */
export const useLanguage = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => current
  );

type DesktopWords = { setWords?: (words: Partial<Words>) => void };

/** Answers whether it worked. Without a connection the website cannot fetch a language it never had. */
export async function setLanguage(next: Language): Promise<boolean> {
  wanted = next;
  let loaded: Partial<Words> = {};
  try {
    if (next !== "en") loaded = (await LOADERS[next]()).default;
  } catch (error) {
    console.warn("The language could not be loaded", error);
    return false;
  }
  if (wanted !== next) return true; // another one was chosen meanwhile

  current = next;
  words = loaded;
  // Tells the browser which shapes Chinese and Japanese characters have, and how "i" is written large in Turkish.
  document.documentElement.lang = LANGUAGES.find(({ id }) => id === next)!.code;
  // The desktop app's menus are outside the page.
  (window as unknown as { elelany?: DesktopWords }).elelany?.setWords?.(loaded);
  try {
    window.localStorage.setItem(LANGUAGE_KEY, next);
  } catch {
    // Without storage it lasts until the app is closed.
  }
  listeners.forEach((listener) => listener());
  return true;
}

/** Before the first picture, so that the app does not start in English and then change. */
export async function startLanguage(): Promise<void> {
  let saved: string | null = null;
  try {
    saved = window.localStorage.getItem(LANGUAGE_KEY);
  } catch {
    // no storage
  }
  if (saved && LANGUAGES.some(({ id }) => id === saved) && saved !== "en") await setLanguage(saved as Language);
}
