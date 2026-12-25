export function EmojiModernIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="composer-media-svg" fill="none" stroke="currentColor" strokeWidth="1.68" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="8.25" />
      <path d="M8.8 14.2c.82 1.16 1.96 1.8 3.2 1.8 1.24 0 2.38-.64 3.2-1.8" />
      <circle cx="9.25" cy="10.25" r=".85" fill="currentColor" stroke="none" />
      <circle cx="14.75" cy="10.25" r=".85" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function StickerModernIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="composer-media-svg" fill="none" stroke="currentColor" strokeWidth="1.68" strokeLinecap="round" strokeLinejoin="round">
      <path d="M7 4.75h7.6c2.96 0 4.4 0 5.3.92.9.9.9 2.34.9 5.3v4.3c0 2.96 0 4.4-.92 5.3-.9.9-2.34.9-5.3.9h-5.1c-2.96 0-4.4 0-5.3-.92-.9-.9-.9-2.34-.9-5.3V8A3.25 3.25 0 0 1 7 4.75Z" />
      <path d="M13.25 4.75v3A2.75 2.75 0 0 0 16 10.5h4.75" />
      <path d="M8.3 13.2c.9-1.4 2.3-2.2 3.7-2.2 1.42 0 2.82.8 3.72 2.2" />
      <circle cx="9.15" cy="9.9" r=".85" fill="currentColor" stroke="none" />
      <circle cx="14.85" cy="9.9" r=".85" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function AnimatedEmojiIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="composer-media-svg" fill="none" stroke="currentColor" strokeWidth="1.68" strokeLinecap="round" strokeLinejoin="round">
      <rect x="4.75" y="4.75" width="14.5" height="14.5" rx="4" />
      <path d="M9 14.2c.78 1 1.82 1.55 3 1.55s2.22-.55 3-1.55" />
      <circle cx="9.2" cy="10.1" r=".8" fill="currentColor" stroke="none" />
      <circle cx="14.8" cy="10.1" r=".8" fill="currentColor" stroke="none" />
      <path d="M19.25 8.25 21 7.1v4.2l-1.75-1.05" />
    </svg>
  );
}

export function KeyboardIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="composer-media-svg" fill="none" stroke="currentColor" strokeWidth="1.68" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3.25" y="6" width="17.5" height="12" rx="2.75" />
      <path d="M7 9.75h.01M10.35 9.75h.01M13.7 9.75h.01M17 9.75h.01M7 14.25h.01M17 14.25h.01M10 14.25h4" />
    </svg>
  );
}

const PICKER_ICONS = {
  recent: <><circle cx="12" cy="12" r="8.25" /><path d="M12 7.6V12l2.9 1.9" /></>,
  favorites: <path d="m12 4 2.4 4.95 5.35.75-3.9 3.75.95 5.35L12 16.25 7.2 18.8l.95-5.35-3.9-3.75 5.35-.75L12 4Z" />,
  search: <><circle cx="11" cy="11" r="6.5" /><path d="m19.5 19.5-3.9-3.9" /></>,
  add: <path d="M12 5.5v13M5.5 12h13" />,
  close: <path d="m7 7 10 10M17 7 7 17" />,
  backspace: <><path d="M9 5.75h9A2.75 2.75 0 0 1 20.75 8.5v7A2.75 2.75 0 0 1 18 18.25H9L3.25 12 9 5.75Z" /><path d="m11.25 9.5 5 5M16.25 9.5l-5 5" /></>,
};

export function PickerIcon({ name }: { name: keyof typeof PICKER_ICONS }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-[23px] w-[23px]" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      {PICKER_ICONS[name]}
    </svg>
  );
}
