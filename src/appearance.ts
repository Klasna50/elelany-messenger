import { useSyncExternalStore } from "react";
import { registerPlugin, SystemBars, SystemBarsStyle } from "@capacitor/core";
import { isPhoneApp } from "./platform";

// Light, dark, or whatever the device is set to. The colours themselves are in
// index.css: every Tailwind colour name has a dark value there, so a new screen
// is dark by itself as long as it uses those names and no fixed colours.

export type Mode = "automatic" | "light" | "dark";
/** Themes with grays of their own. Each is a light or a dark one, and everything made for those holds for it too. */
export type Palette = "gray" | "monochrome" | "sand" | "graphite" | "midnight" | "black";
export type Appearance = Mode | Palette;

/** `ground` is the one in index.css. */
export const PALETTES: Record<Palette, { dark: boolean; ground: string }> = {
  gray: { dark: false, ground: "#d6d8db" },
  monochrome: { dark: false, ground: "#f3f3f3" },
  sand: { dark: false, ground: "#f0e7d7" },
  graphite: { dark: true, ground: "#1b1b1c" },
  midnight: { dark: true, ground: "#0e172b" },
  black: { dark: true, ground: "#000000" },
};

const APPEARANCE_KEY = "elelany-appearance";
const deviceIsDark = window.matchMedia("(prefers-color-scheme: dark)");
const listeners = new Set<() => void>();

let chosen: Appearance = "automatic";

/** What surrounds the page: keyboard, menus and the first picture at the start. Appearance.java and Appearance.swift. */
const phone = registerPlugin<{ set(options: { appearance: Mode }): Promise<void> }>("Appearance");
type Desktop = { setAppearance?: (appearance: Mode) => void };

const isPalette = (appearance: string | null): appearance is Palette => appearance !== null && Object.prototype.hasOwnProperty.call(PALETTES, appearance);
const palette = () => (isPalette(chosen) ? PALETTES[chosen] : null);
/** The phone and the desktop app know only light and dark. */
const mode = (): Mode => (isPalette(chosen) ? (PALETTES[chosen].dark ? "dark" : "light") : chosen);

export const isDark = () => mode() === "dark" || (mode() === "automatic" && deviceIsDark.matches);

/** The phone's own clock and signs have to be readable on the app's colours. */
export function showSystemBars(onDark = isDark()): void {
  if (isPhoneApp) void SystemBars.setStyle({ style: onDark ? SystemBarsStyle.Dark : SystemBarsStyle.Light });
}

function show(): void {
  const dark = isDark();
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  if (isPalette(chosen)) document.documentElement.dataset.palette = chosen;
  else delete document.documentElement.dataset.palette;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", palette()?.ground || (dark ? "#11171d" : "#fb923c"));
  showSystemBars();
  listeners.forEach((listener) => listener());
}

function tellDevice(): void {
  if (isPhoneApp) void phone.set({ appearance: mode() }).catch(() => undefined);
  (window as unknown as { elelany?: Desktop }).elelany?.setAppearance?.(mode());
}

export function setAppearance(next: Appearance): void {
  chosen = next;
  try {
    window.localStorage.setItem(APPEARANCE_KEY, next);
  } catch {
    // Without storage it lasts until the app is closed.
  }
  tellDevice();
  show();
}

/** Before the first picture, so that the app does not start light and then turn dark. */
export function startAppearance(): void {
  try {
    const saved = window.localStorage.getItem(APPEARANCE_KEY);
    if (saved === "light" || saved === "dark" || isPalette(saved)) chosen = saved;
  } catch {
    // no storage
  }
  deviceIsDark.addEventListener("change", show);
  tellDevice();
  show();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export const useAppearance = () => useSyncExternalStore(subscribe, () => chosen);
export const useDark = () => useSyncExternalStore(subscribe, isDark);
