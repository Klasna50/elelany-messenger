import type { CSSProperties } from "react";

// Colours that are not in index.css: the ones a person chose, for the app or for words in a message.

export type Hsl = { h: number; s: number; l: number };

const pen = document.createElement("canvas").getContext("2d");

/** Null for what is no plain colour, such as var(…), and for see-through ones. */
export function parseColor(color: string): Hsl | null {
  if (!pen || !color || color.includes("var(")) return null;
  pen.fillStyle = "#010203";
  pen.fillStyle = color;
  const hex = /^#(..)(..)(..)$/.exec(String(pen.fillStyle));
  if (!hex || pen.fillStyle === "#010203") return null;

  const [r, g, b] = hex.slice(1).map((part) => parseInt(part, 16) / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (!d) return { h: 0, s: 0, l };
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: h * 60, s, l };
}

export const colorCss = ({ h, s, l }: Hsl) => `hsl(${Math.round(h)} ${Math.round(s * 100)}% ${Math.round(l * 100)}%)`;

/** The same hue, deep enough for white words on it. */
export function darkTint(color: string, l: number): string {
  const hsl = parseColor(color);
  return hsl ? colorCss({ h: hsl.h, s: Math.min(hsl.s, 0.4), l }) : color;
}

/** The theme's colours: light tints become deep ones, and the deep one for words becomes light. */
export function darkThemeStyle(style: CSSProperties): CSSProperties {
  const light = style as Record<string, string>;
  const main = parseColor(light["--accent-400"]);
  if (!main) return style;

  const shade = (s: number, l: number) => colorCss({ h: main.h, s: Math.min(main.s, s), l });
  const strong = parseColor(light["--accent-500"]) || main;
  return {
    ...style,
    "--accent-50": shade(0.3, 0.2),
    "--accent-100": shade(0.3, 0.26),
    "--accent-200": shade(0.34, 0.34),
    "--accent-300": shade(0.5, 0.48),
    "--accent-500": colorCss({ ...strong, l: Math.max(strong.l, 0.48) }),
    "--accent-700": shade(0.85, 0.77),
    "--app-gradient-a": darkTint(light["--app-gradient-a"], 0.24),
    "--app-gradient-b": darkTint(light["--app-gradient-b"], 0.29),
    "--app-gradient-c": darkTint(light["--app-gradient-c"], 0.26),
  } as CSSProperties;
}

/**
 * The theme's colours with less (below 1) or more (up to 2) colour in them. Less mixes each with the gray that is
 * as bright. Most are as full as they get at their brightness, so more also brings them nearer to the middle.
 */
export function saturateThemeStyle(style: CSSProperties, amount: number): CSSProperties {
  if (amount === 1) return style;
  return Object.fromEntries(
    Object.entries(style).map(([name, color]) => {
      const hsl = parseColor(String(color));
      if (!hsl) return [name, color];
      if (amount < 1) {
        const [r, g, b] = [1, 3, 5].map((start) => parseInt(String(pen!.fillStyle).slice(start, start + 2), 16));
        const gray = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        return [name, `rgb(${[r, g, b].map((part) => Math.round(gray + (part - gray) * amount)).join(" ")})`];
      }
      const more = amount - 1;
      // Words have to stay readable, and tints must not turn into full colours.
      const nearer = name === "--accent-700" ? 0 : /-(300|400|500)$/.test(name) ? 0.55 : 0.2;
      return [name, colorCss({ h: hsl.h, s: hsl.s ? hsl.s + (1 - hsl.s) * more * 0.6 : 0, l: hsl.l + (0.5 - hsl.l) * more * nearer })];
    })
  ) as CSSProperties;
}

/** Words in a dark colour, made light enough to be read on a dark bubble. */
export function readableOnDark(color: string): string {
  const hsl = parseColor(color);
  // Blue and violet look darker than other colours of the same lightness.
  const least = hsl && hsl.s > 0.3 && hsl.h > 210 && hsl.h < 300 ? 0.74 : 0.64;
  if (!hsl || hsl.l >= least) return color;
  return colorCss({ ...hsl, l: hsl.s < 0.5 && hsl.l < 0.4 ? 0.85 : least });
}

/** White or light gray, as copied from a dark page. Most people would read it on a light bubble. */
export function isPaleGray(color: string): boolean {
  const hsl = parseColor(color);
  return Boolean(hsl && hsl.l > 0.65 && (hsl.s < 0.35 || hsl.l > 0.95));
}

/**
 * Colours inside a message were chosen on a light bubble. Marked words keep their light marker and get dark letters.
 * What the message itself says is not changed, only how it is shown here. The result still has to be cleaned.
 */
export function messageColorsOnDark(html: string): string {
  if (!/color|background/i.test(html)) return html;
  const template = document.createElement("template");
  template.innerHTML = html;

  const walk = (parent: ParentNode, marked: boolean, colored: boolean) => {
    for (const element of Array.from(parent.children)) {
      const style = (element as HTMLElement).style;
      // Files, answers and forwarded messages: index.css.
      if (!style || element.matches("[data-attachment], [data-message-context], [data-forwarded-message], [data-sticker]")) continue;

      let onMarker = marked;
      let hasColor = colored;
      const background = parseColor(style.backgroundColor);
      if (background && background.l > 0.96) {
        style.removeProperty("background-color"); // the page it was copied from
      } else if (background && background.l > 0.6) {
        onMarker = true;
        if (!style.color && !colored) style.color = "#1f2937";
      }
      if (style.color) {
        hasColor = true;
        if (!onMarker) style.color = readableOnDark(style.color);
      }
      walk(element, onMarker, hasColor);
    }
  };

  walk(template.content, false, false);
  return template.innerHTML;
}
