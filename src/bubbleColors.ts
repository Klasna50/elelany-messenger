import { useSyncExternalStore, type CSSProperties } from "react";
import { colorCss, parseColor, type Hsl } from "./darkColors";

// The colors of the message bubbles, chosen in the settings and kept on this device. They take the place of the
// theme's. Only the hue of a chosen color counts: how light a bubble is follows from the words, which have to
// stay readable on it.

export type BubbleSide = "mine" | "theirs";
/** An empty color is the theme's. Without a saturation of its own the bubble stays as the theme made it. */
export type BubbleColor = { color: string; saturation: number | null };

export const USUAL_SATURATION = 50;
const STORAGE_KEY = "elelany-bubble-colors";
const UNTOUCHED: BubbleColor = { color: "", saturation: null };

const valid = (value: unknown): BubbleColor => {
  const { color, saturation } = (value || {}) as Partial<BubbleColor>;
  return {
    color: typeof color === "string" && /^#[0-9a-f]{6}$/i.test(color) ? color : "",
    saturation: typeof saturation === "number" && saturation >= 0 && saturation <= 100 ? saturation : null,
  };
};

let chosen: Record<BubbleSide, BubbleColor> = (() => {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
    return { mine: valid(saved.mine), theirs: valid(saved.theirs) };
  } catch {
    return { mine: UNTOUCHED, theirs: UNTOUCHED };
  }
})();
const listeners = new Set<() => void>();

export function setBubbleColor(side: BubbleSide, change: Partial<BubbleColor>) {
  chosen = { ...chosen, [side]: { ...chosen[side], ...change } };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(chosen));
  } catch {
    // Without storage it lasts until the app is closed.
  }
  listeners.forEach((listener) => listener());
}

export const resetBubbleColor = (side: BubbleSide) => setBubbleColor(side, UNTOUCHED);

export const isUntouched = ({ color, saturation }: BubbleColor) => !color && saturation === null;

export const useBubbleColors = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => chosen
  );

function brightness({ h, s, l }: Hsl): number {
  const part = (n: number) => {
    const k = (n + h / 30) % 12;
    const value = l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * part(0) + 0.7152 * part(8) + 0.0722 * part(4);
}

/** The ground of a bubble: pale in the light and deep in the dark, and never so strong that its words are hard to read. */
export function bubbleGround(color: string, saturation: number, dark: boolean): string {
  const hsl = parseColor(color) || { h: 0, s: 0, l: 0.5 };
  const amount = saturation / 100;
  // Gray has no hue that could be made stronger.
  const ground = { h: hsl.h, s: hsl.s < 0.06 ? 0 : amount * 0.95, l: dark ? 0.21 + amount * 0.13 : 0.94 - amount * 0.16 };
  if (!ground.s) ground.l = dark ? 0.25 : 0.91;
  // Dark is measured against its light gray words, light against its dark ones.
  while (dark ? ground.l > 0.1 && brightness(ground) > 0.075 : ground.l < 0.97 && brightness(ground) < 0.56) ground.l += dark ? -0.01 : 0.01;
  return colorCss(ground);
}

/** What the app's outermost element gets for it. `themeColor` is the hue of bubbles without a color of their own. */
export function bubbleStyle(colors: Record<BubbleSide, BubbleColor>, themeColor: string, dark: boolean) {
  const style: Record<string, string> = {};
  const marks: Record<string, string> = {};
  for (const side of ["mine", "theirs"] as const) {
    if (isUntouched(colors[side])) continue;
    style[`--bubble-${side}`] = bubbleGround(colors[side].color || themeColor, colors[side].saturation ?? USUAL_SATURATION, dark);
    marks[`data-bubble-${side}`] = "";
  }
  return { style: style as CSSProperties, marks };
}
