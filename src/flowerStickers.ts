// Built-in watercolor flower stickers (transparent PNGs, 384px). Separate image
// files, so they load when shown instead of being part of the app's main file.
// Merged into the built-in sticker list in App.tsx.
import f01 from "./assets/stickers/flower-01.png";
import f02 from "./assets/stickers/flower-02.png";
import f03 from "./assets/stickers/flower-03.png";
import f04 from "./assets/stickers/flower-04.png";

export type FlowerSticker = { id: string; label: string; accent: string; bg: string; src: string };

export const FLOWER_STICKERS: FlowerSticker[] = [
  { id: "flower-dusty-rose", label: "Dusty Rose Blossoms", accent: "#c9a2c0", bg: "transparent", src: f01 },
  { id: "flower-pink-peony", label: "Pink Peony", accent: "#e07a99", bg: "transparent", src: f02 },
  { id: "flower-ivory", label: "Ivory Blossoms", accent: "#d9c7a0", bg: "transparent", src: f03 },
  { id: "flower-blush-twin", label: "Blush Twin Flowers", accent: "#f0aec0", bg: "transparent", src: f04 },
];
