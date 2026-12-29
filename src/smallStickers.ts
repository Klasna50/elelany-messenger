// Small copies of the built-in stickers (build/make_small_stickers.py). A phone has unpacked them before anybody sees a
// gap, where the large ones came up one after the other while the picker was already open.
const large = import.meta.glob<string>("./assets/stickers/*.png", { eager: true, import: "default" });
const small = import.meta.glob<string>("./assets/stickers/small/*.webp", { eager: true, import: "default" });

const nameOf = (path: string) => path.replace(/^.*\/|\.\w+$/g, "");
const smallByName = Object.fromEntries(Object.entries(small).map(([path, src]) => [nameOf(path), src]));
const smallBySrc = Object.fromEntries(Object.entries(large).map(([path, src]) => [src, smallByName[nameOf(path)]]));

/** The same picture, small enough to be there at once. A sticker of one's own stays as it is. */
export const smallSticker = (src: string | undefined) => (src && smallBySrc[src]) || src;
