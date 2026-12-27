import { useSyncExternalStore } from "react";
import { registerPlugin, SystemBars, SystemBarsStyle } from "@capacitor/core";
import { isPhoneApp } from "./platform";

// Light, dark, or whatever the device is set to. The colours themselves are in
// index.css: every Tailwind colour name has a dark value there, so a new screen
// is dark by itself as long as it uses those names and no fixed colours.

export type Appearance = "automatic" | "light" | "dark";

const APPEARANCE_KEY = "elelany-appearance";
const deviceIsDark = window.matchMedia("(prefers-color-scheme: dark)");
const listeners = new Set<() => void>();

let chosen: Appearance = "automatic";

/** What surrounds the page: keyboard, menus and the first picture at the start. Appearance.java and Appearance.swift. */
const phone = registerPlugin<{ set(options: { appearance: Appearance }): Promise<void> }>("Appearance");
type Desktop = { setAppearance?: (appearance: Appearance) => void };

export const isDark = () => chosen === "dark" || (chosen === "automatic" && deviceIsDark.matches);

/** The phone's own clock and signs have to be readable on the app's colours. */
export function showSystemBars(onDark = isDark()): void {
  if (isPhoneApp) void SystemBars.setStyle({ style: onDark ? SystemBarsStyle.Dark : SystemBarsStyle.Light });
}

function show(): void {
  const dark = isDark();
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? "#11171d" : "#fb923c");
  showSystemBars();
  listeners.forEach((listener) => listener());
}

function tellDevice(): void {
  if (isPhoneApp) void phone.set({ appearance: chosen }).catch(() => undefined);
  (window as unknown as { elelany?: Desktop }).elelany?.setAppearance?.(chosen);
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
    if (saved === "light" || saved === "dark") chosen = saved;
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
