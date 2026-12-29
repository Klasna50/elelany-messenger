import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type MouseEventHandler, type ReactNode, type SyntheticEvent } from "react";
import { isKeyboardUp, isTyping, keyboardCover, keyboardTop, makesRoomForKeyboard } from "./keyboardSpace";
import { t, type TextKey } from "./language";
import { PickerIcon } from "./pickerIcons";
import { settleHeight, slidePicker } from "./pickerSlide";

export type PickerTab = "emojis" | "stickers" | "animated";
export type PickerItem = { id: string; label: string; src?: string; emoji?: string; search?: string };
/** `icon` is an emoji or the address of a picture; the sections "recent" and "favorites" have
 *  their own. `hint` is what an empty section says. */
export type PickerSection = { id: string; label: string; icon?: string; items: PickerItem[]; hint?: string };

const TABS: { id: PickerTab; label: TextKey; cell: number; picture: string }[] = [
  { id: "emojis", label: "Emojis", cell: 42, picture: "h-[30px] w-[30px]" },
  { id: "stickers", label: "Stickers", cell: 78, picture: "h-full w-full p-1.5" },
  { id: "animated", label: "Animated", cell: 56, picture: "h-[42px] w-[42px]" },
];

const HOLD_MS = 450;
const focusInPlace = (field: HTMLInputElement | null) => field?.focus({ preventScroll: makesRoomForKeyboard() });
const ROUND_BUTTON = "flex h-10 w-11 shrink-0 items-center justify-center rounded-full text-slate-500 active:bg-shade/5";

type Props = {
  /** null while closed. */
  tab: PickerTab | null;
  sections: Record<PickerTab, PickerSection[]>;
  loading: boolean;
  /** Takes the place of the stickers while packs are added or deleted. */
  packManager: ReactNode;
  renderEmoji: (emoji: string) => ReactNode;
  onTab: (tab: PickerTab) => void;
  onPick: (tab: PickerTab, id: string) => void;
  /** Holding a sticker or an animated emoji. Returns whether it is a favorite now. */
  onHold: (tab: PickerTab, id: string) => boolean;
  onManagePacks: () => void;
  onBackspace: () => void;
  onMouseDown: MouseEventHandler;
};

/** The phone's one place for emojis, stickers and animated emojis: it opens where the keyboard was. */
export function PhonePicker({ tab, sections, loading, packManager, renderEmoji, onTab, onPick, onHold, onManagePacks, onBackspace, onMouseDown }: Props) {
  const open = tab !== null;
  const [searching, setSearching] = useState(false);
  const [notice, setNotice] = useState<{ text: string } | null>(null);

  // Closed, it keeps what it showed: for sliding out, and to be back at once.
  const lastTab = useRef<PickerTab>("emojis");
  const visited = useRef(new Set<PickerTab>());
  if (tab) {
    lastTab.current = tab;
    visited.current.add(tab);
  }
  const shownTab = lastTab.current;

  // Emojis and stickers get ready while nobody waits for them, so that the first opening is as smooth as the next.
  const [, setReady] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      visited.current.add("emojis");
      setReady(true);
    }, 2500);
    const next = window.setTimeout(() => {
      visited.current.add("stickers");
      setReady(false);
    }, 3500);
    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(next);
    };
  }, []);

  // It slides, unless the keyboard is on its way in or out: then it must be in its place at once.
  const [place, setPlace] = useState(() => ({ open, top: keyboardTop(), cover: keyboardCover(), slides: false }));
  if (open !== place.open) setPlace({ open, top: keyboardTop(), cover: keyboardCover(), slides: !isKeyboardUp() && !isTyping() });
  const rootRef = useRef<HTMLDivElement | null>(null);
  // How far it has come: turned back on its way, it goes on from there.
  const there = useRef(0);
  useLayoutEffect(() => {
    const rest = () => setPlace((now) => (now === place ? { ...place, slides: false } : now));
    const stop = place.slides ? slidePicker(rootRef.current!, place.open, there.current, rest) : null;
    if (stop) return () => void (there.current = stop());
    // It has slid away already: in an iPhone's browser, where its height glides with the keyboard, that must not move it again.
    if (!place.open && there.current < 1) settleHeight(rootRef.current!);
    there.current = place.open ? 1 : 0;
    if (place.slides) rest();
  }, [place]);

  useEffect(() => {
    if (shownTab !== "animated" || !open) setSearching(false);
  }, [shownTab, open]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 1600);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const hold = (heldTab: PickerTab, id: string) => {
    setNotice({ text: onHold(heldTab, id) ? t("Added to favorites") : t("Removed from favorites") });
  };

  return (
    <div
      ref={rootRef}
      className="phone-picker"
      // On its way out it still needs its height.
      data-open={open || place.slides || undefined}
      data-slides={place.slides || undefined}
      style={{ "--keyboard-top": `${place.top}px`, "--keyboard-cover": `${place.cover}px` } as CSSProperties}
      onMouseDown={onMouseDown}
    >
      <div className="phone-picker-home" />
      <div className="phone-picker-panel" aria-hidden={!open}>
        {TABS.filter(({ id }) => visited.current.has(id)).map(({ id }) => {
          const hidden = id !== shownTab;
          if (id === "stickers" && packManager) {
            return <div key="packs" hidden={hidden} className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2">{packManager}</div>;
          }
          return (
            <PickerPage
              key={id}
              tab={id}
              hidden={hidden}
              sections={sections[id]}
              loading={id === "animated" && loading}
              searching={id === "animated" && searching}
              renderEmoji={renderEmoji}
              onPick={onPick}
              onHold={hold}
              onStopSearching={() => setSearching(false)}
            />
          );
        })}

        {notice ? (
          <div role="status" className="pointer-events-none absolute inset-x-0 bottom-[84px] text-center">
            <span className="rounded-full bg-slate-800/90 px-3.5 py-2 text-[13px] font-semibold text-white shadow-lg">{notice.text}</span>
          </div>
        ) : null}

        <div className="phone-picker-tabs flex shrink-0 items-center justify-between px-1.5 pt-1">
          {shownTab === "animated" ? (
            <button type="button" className={ROUND_BUTTON} aria-label={t("Search animated emojis")} onClick={() => setSearching(true)}>
              <PickerIcon name="search" />
            </button>
          ) : shownTab === "stickers" ? (
            <button type="button" className={ROUND_BUTTON} aria-label={packManager ? t("Back to the stickers") : t("Add a sticker pack")} onClick={onManagePacks}>
              <PickerIcon name={packManager ? "close" : "add"} />
            </button>
          ) : <span className="w-11" />}

          <div role="tablist" className="flex rounded-full bg-shade/[0.06] p-[3px]">
            {TABS.map(({ id, label }) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={id === shownTab}
                className={`h-[34px] rounded-full px-4 text-[14px] font-semibold ${id === shownTab ? "bg-white text-[var(--accent-700)] shadow-sm" : "text-slate-500"}`}
                onClick={() => onTab(id)}
              >
                {t(label)}
              </button>
            ))}
          </div>

          {shownTab === "stickers" ? <span className="w-11" /> : <BackspaceButton onPress={onBackspace} />}
        </div>
      </div>
    </div>
  );
}

/** Hundreds of pictures: drawn again only when they change. `waits`: they come from the internet, once they are in view. */
const PickerGrid = memo(function PickerGrid({ section: { id, label, items, hint }, cell, picture, waits, renderEmoji }: {
  section: PickerSection;
  cell: number;
  picture: string;
  waits: boolean;
  renderEmoji: Props["renderEmoji"];
}) {
  return (
    <section data-section={id} aria-label={label}>
      <h3 className="px-1.5 pb-1 pt-2.5 text-[12px] font-semibold text-slate-500">{label}</h3>
      {items.length ? (
        <div className="grid" style={{ gridTemplateColumns: `repeat(auto-fill, minmax(${cell}px, 1fr))` }}>
          {items.map((item) => (
            <button key={item.id} type="button" data-item={item.id} aria-label={item.label} className="flex items-center justify-center rounded-xl active:bg-shade/[0.07]" style={{ height: cell }}>
              <span className={`pointer-events-none flex items-center justify-center text-[42px] leading-none ${picture}`}>
                {item.src ? <img src={item.src} alt="" loading={waits ? "lazy" : "eager"} decoding={waits ? "async" : "sync"} draggable={false} className="h-full w-full object-contain" /> : renderEmoji(item.emoji || "")}
              </span>
            </button>
          ))}
        </div>
      ) : (
        <p className="px-1.5 pb-2 text-[14px] text-slate-400">{hint}</p>
      )}
    </section>
  );
});

/** One tab: its sections one below the other, and above them an icon for each to jump there. */
function PickerPage({ tab, hidden, sections, loading, searching, renderEmoji, onPick, onHold, onStopSearching }: {
  tab: PickerTab;
  hidden: boolean;
  sections: PickerSection[];
  loading: boolean;
  searching: boolean;
  renderEmoji: Props["renderEmoji"];
  onPick: Props["onPick"];
  onHold: (tab: PickerTab, id: string) => void;
  onStopSearching: () => void;
}) {
  const { cell, picture } = TABS.find(({ id }) => id === tab)!;
  const listRef = useRef<HTMLDivElement | null>(null);
  const stripRef = useRef<HTMLDivElement | null>(null);
  const [current, setCurrent] = useState<string | undefined>(sections[0]?.id);
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (!searching) setQuery("");
  }, [searching]);

  const words = query.trim().toLowerCase();
  const shown = useMemo(() => {
    if (!words) return sections;
    const found = sections.filter(({ id }) => id !== "recent" && id !== "favorites").flatMap(({ items }) => items.filter(({ label, search }) => (search || label).toLowerCase().includes(words)));
    return [{ id: "results", label: t("Results"), items: found, hint: t("Nothing found.") }];
  }, [sections, words]);

  const grids = useMemo(
    () => shown.map((section) => <PickerGrid key={section.id} section={section} cell={cell} picture={picture} waits={tab === "animated"} renderEmoji={renderEmoji} />),
    [shown, cell, picture, renderEmoji]
  );

  const sectionElements = () => Array.from(listRef.current!.querySelectorAll<HTMLElement>("[data-section]"));
  const markSectionInView = () => {
    const top = listRef.current!.scrollTop + 24;
    const passed = sectionElements().filter((element) => element.offsetTop <= top);
    if (passed.length) setCurrent(passed[passed.length - 1].dataset.section);
  };

  // A new favorite makes the list longer above what is being looked at, which must stay where it is.
  const before = useRef({ height: 0, words: "" });
  useLayoutEffect(() => {
    if (hidden) return;
    const list = listRef.current!;
    const { height } = before.current;
    if (words !== before.current.words) list.scrollTop = 0;
    else if (height && current !== "recent" && current !== "favorites") list.scrollTop += list.scrollHeight - height;
    before.current = { height: list.scrollHeight, words };
    markSectionInView();
  }, [grids, hidden]);

  useEffect(() => {
    const strip = stripRef.current;
    const mark = strip?.querySelector("[aria-current]")?.getBoundingClientRect();
    if (hidden || !strip || !mark) return;
    // Not `scrollIntoView`, which moves the page as well while the picker still lies below its edge.
    const { left, right } = strip.getBoundingClientRect();
    strip.scrollLeft += Math.min(0, mark.left - left) + Math.max(0, mark.right - right);
  }, [current, hidden]);

  // The last sections may be too short to reach the top. The one jumped to counts all the same.
  const jumped = useRef(false);
  const jumpTo = (id: string) => {
    const list = listRef.current!;
    const from = list.scrollTop;
    list.scrollTop = sectionElements().find((element) => element.dataset.section === id)!.offsetTop;
    jumped.current = list.scrollTop !== from;
    setCurrent(id);
  };
  const followScroll = () => {
    if (jumped.current) jumped.current = false;
    else markSectionInView();
  };

  // A tap picks, holding makes it a favorite.
  const holding = useRef(0);
  const held = useRef(false);
  const itemId = (event: SyntheticEvent) => (event.target as Element).closest<HTMLElement>("[data-item]")?.dataset.item;
  const stopHolding = () => window.clearTimeout(holding.current);
  useEffect(() => stopHolding, []);

  return (
    <div hidden={hidden} className="flex min-h-0 flex-1 flex-col [&[hidden]]:hidden">
      {searching ? (
        <div className="flex shrink-0 items-center gap-1 px-2 pb-1 pt-2">
          <input
            ref={focusInPlace}
            type="text"
            inputMode="search"
            enterKeyHint="done"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") event.currentTarget.blur();
            }}
            placeholder={t("Search animated emojis")}
            aria-label={t("Search animated emojis")}
            className="h-9 min-w-0 flex-1 rounded-full bg-white px-4 text-[16px] text-slate-700 outline-none placeholder:text-slate-400"
          />
          <button type="button" className="h-9 shrink-0 px-2 text-[15px] font-semibold text-slate-500" onClick={onStopSearching}>{t("Cancel")}</button>
        </div>
      ) : (
        <div ref={stripRef} className="flex shrink-0 gap-0.5 overflow-x-auto px-1.5 pb-1 pt-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {sections.map(({ id, label, icon }) => (
            <button
              key={id}
              type="button"
              aria-label={label}
              aria-current={id === current || undefined}
              className={`flex h-9 min-w-[32px] max-w-[52px] flex-1 items-center justify-center rounded-xl text-slate-500 ${id === current ? "bg-white shadow-sm" : "opacity-60 grayscale dark:opacity-80 dark:brightness-150"}`}
              onClick={() => jumpTo(id)}
            >
              <span className="pointer-events-none flex h-[23px] w-[23px] items-center justify-center text-[21px] leading-none">
                {id === "recent" || id === "favorites" ? (
                  <PickerIcon name={id} />
                ) : icon?.includes("/") ? (
                  <img src={icon} alt="" draggable={false} className="h-full w-full object-contain" />
                ) : (
                  renderEmoji(icon || "")
                )}
              </span>
            </button>
          ))}
        </div>
      )}

      <div
        ref={listRef}
        className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-2 [overflow-anchor:none]"
        onScroll={followScroll}
        onPointerDown={(event) => {
          held.current = false;
          const id = itemId(event);
          if (!id || tab === "emojis") return;
          holding.current = window.setTimeout(() => {
            held.current = true;
            onHold(tab, id);
          }, HOLD_MS);
        }}
        onPointerUp={stopHolding}
        onPointerCancel={stopHolding}
        onPointerLeave={stopHolding}
        onContextMenu={(event) => event.preventDefault()}
        onClick={(event) => {
          const id = itemId(event);
          if (id && !held.current) onPick(tab, id);
        }}
      >
        {loading ? <p className="px-1.5 pt-3 text-[14px] text-slate-400">{t("Loading animated emojis…")}</p> : grids}
      </div>
    </div>
  );
}

/** Like the key on the keyboard: it goes on for as long as it is held. */
function BackspaceButton({ onPress }: { onPress: () => void }) {
  const timer = useRef(0);
  const latest = useRef(onPress);
  latest.current = onPress;
  const stop = () => window.clearTimeout(timer.current);
  useEffect(() => stop, []);

  const press = (nextIn: number) => {
    latest.current();
    timer.current = window.setTimeout(() => press(90), nextIn);
  };

  return (
    <button
      type="button"
      className={ROUND_BUTTON}
      aria-label={t("Delete")}
      onPointerDown={() => press(420)}
      onPointerUp={stop}
      onPointerCancel={stop}
      onPointerLeave={stop}
      onContextMenu={(event) => event.preventDefault()}
    >
      <PickerIcon name="backspace" />
    </button>
  );
}
