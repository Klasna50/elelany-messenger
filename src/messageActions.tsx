import type { TextKey } from "./language";

/** What can be done with a message. The menus on computers and the one under a finger show the same. */
export type MessageAction = { id: keyof typeof ICONS; label: TextKey; run: () => void };

const ICONS = {
  answer: "M9.500 5.500 4 11l5.500 5.500v-3.300c4.700 0 8 1.300 10.500 4.800-.8-5.500-4-9-10.500-9.300z",
  quote: "M10 7c-3 .8-4.500 3-4.500 6v4h5v-5H8c0-1.600.8-2.700 2.500-3.200zM19 7c-3 .8-4.500 3-4.500 6v4h5v-5H17c0-1.600.8-2.700 2.500-3.200z",
  forward: "M14.500 5.500 20 11l-5.500 5.500v-3.300c-4.700 0-8 1.300-10.500 4.800.8-5.500 4-9 10.500-9.300z",
  copy: "M9 8.500h9.500V20H9zM15 8.500V4H5.500v11.500H9",
  info: "M12 20.500a8.500 8.500 0 1 0 0-17 8.500 8.500 0 0 0 0 17M12 11.200v5M12 8h.01",
  edit: "M4.500 19.500l1-4L16 5l3 3L8.500 18.500zM13.800 7.200l3 3",
  delete: "M4.500 6.500h15M9.500 6.500V4h5v2.500M6.500 6.500l1 14h9l1-14M10 10.500v6M14 10.500v6",
};

/** The signs that the menus on computers have always had. */
const SIGNS = { answer: "↩", quote: "❝", forward: "↪", copy: "⧉", info: "ⓘ", edit: "✎", delete: "🗑" };

export const actionSign = (id: MessageAction["id"]) => SIGNS[id];

export function ActionIcon({ id, size = 21 }: { id: MessageAction["id"]; size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={ICONS[id]} />
    </svg>
  );
}
