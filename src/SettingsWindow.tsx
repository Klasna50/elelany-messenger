import { useEffect, useRef, useState, type ReactNode } from "react";
import { t } from "./language";
import { usePhoneLayout } from "./platform";
import { usePressOutside } from "./pressOutside";

const ICONS = {
  account: "M4.5 20.5a7.5 7.5 0 0 1 15 0M12 3.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9z",
  privacy: "M12 3l7.5 3v5.5c0 4.6-3.1 8-7.5 9.5-4.4-1.5-7.5-4.9-7.5-9.5V6zM9 12l2.2 2.2L15.2 10",
  appearance: "M12 3a9 9 0 1 0 0 18c1.4 0 2-.9 2-1.9 0-1.5-1.2-1.7-1.2-2.9 0-.9.7-1.7 1.8-1.7H17a4 4 0 0 0 4-4C21 6.4 17 3 12 3zM7.5 12h.01M9.5 7.8h.01M14.5 7.8h.01",
  chats: "M21 11.5a8.4 8.4 0 0 1-12.3 7.6L3 21l1.9-5.7A8.4 8.4 0 1 1 21 11.5z",
  notifications: "M6 9.5a6 6 0 0 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15.5 6 9.5zM10 20.5a2.3 2.3 0 0 0 4 0",
  language: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c5 5.5 5 12.5 0 18-5-5.5-5-12.5 0-18z",
  app: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 11v5.5M12 7.7h.01",
  search: "M11 4.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM20 20l-4.2-4.2",
  signOut: "M10 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4M15 8l4 4-4 4M19 12H9.5",
  back: "M15 5l-7 7 7 7",
  open: "M9 6l6 6-6 6",
  close: "M6 6l12 12M18 6L6 18",
};

function Icon({ name, className = "h-[22px] w-[22px]" }: { name: keyof typeof ICONS; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={`shrink-0 ${className}`} fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round">
      <path d={ICONS[name]} />
    </svg>
  );
}

export type SettingsPageId = "profile" | "account" | "privacy" | "appearance" | "chats" | "notifications" | "language" | "app";

export type SettingsPage = {
  id: SettingsPageId;
  label: string;
  /** What is set now, shown beside the name. */
  value?: string;
  /** The names of the settings on the page, for the search. */
  finds: string[];
  content: ReactNode;
};

/** A white card with a heading of its own. */
export function SettingsSection({ title, value, note, children }: { title?: string; value?: string; note?: string; children: ReactNode }) {
  return (
    <section className="mb-6 last:mb-0">
      {title ? (
        <h3 className="mb-2 flex items-baseline justify-between gap-3 px-1 text-[14px] font-bold text-slate-700">
          <span>{title}</span>
          {value ? <span className="truncate font-normal text-slate-500">{value}</span> : null}
        </h3>
      ) : null}
      <div className="overflow-hidden rounded-2xl bg-white shadow-sm">{children}</div>
      {note ? <p className="mt-2 px-1 text-[13px] leading-snug text-slate-500">{note}</p> : null}
    </section>
  );
}

/** One line in a card: a name, a few words about it, and what can be done. */
export function SettingsRow({ title, text, children }: { title: ReactNode; text?: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex min-h-[56px] items-center gap-3 border-t border-slate-100 px-4 py-2.5 first:border-t-0">
      <div className="min-w-0 flex-1">
        <div className="text-[15px] text-slate-800 [overflow-wrap:anywhere]">{title}</div>
        {text ? <div className="text-[13px] leading-snug text-slate-500">{text}</div> : null}
      </div>
      {children}
    </div>
  );
}

export function SettingsButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" className="shrink-0 rounded-full bg-slate-100 px-4 py-2 text-[14px] font-semibold text-slate-700 transition hover:bg-slate-200" onClick={onClick}>
      {children}
    </button>
  );
}

/** A few choices side by side, of which one counts. */
export function SettingsChoice<Id extends string>({ label, options, chosen, onChoose }: { label: string; options: Array<{ id: Id; label: ReactNode }>; chosen: Id; onChoose: (id: Id) => void }) {
  return (
    <div role="group" aria-label={label} className="m-3 flex rounded-xl bg-slate-100 p-1">
      {options.map((option) => (
        <button
          key={option.id}
          type="button"
          aria-pressed={chosen === option.id}
          className={`flex min-h-[40px] min-w-0 flex-1 items-center justify-center gap-2 rounded-lg px-1.5 text-[14px] transition ${chosen === option.id ? "bg-white font-bold text-slate-900 shadow-sm dark:bg-slate-300" : "text-slate-600 hover:text-slate-900"}`}
          onClick={() => onChoose(option.id)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

/**
 * The settings: on computers a window with the list at the left and the chosen page beside it,
 * on phones a screen of its own above the menu bar, from which each page opens.
 */
export function SettingsWindow({
  pages,
  page,
  name,
  email,
  avatar,
  onPage,
  onSignOut,
  onClose,
}: {
  pages: SettingsPage[];
  /** Null is the list itself, which only phones show without a page. */
  page: SettingsPageId | null;
  name: string;
  email: string;
  avatar: ReactNode;
  onPage: (page: SettingsPageId | null) => void;
  onSignOut: () => void;
  onClose: () => void;
}) {
  const phone = usePhoneLayout();
  const [search, setSearch] = useState("");
  const windowRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const shown = pages.find(({ id }) => id === page) || (phone ? null : pages[0]);

  // The menu bar stays usable below the phone's list.
  usePressOutside(true, (target) => windowRef.current?.contains(target) || (phone && target.closest("nav")), onClose);
  // Android's back button leads from a page to the list first.
  usePressOutside(phone && shown !== null, () => true, () => onPage(null));

  useEffect(() => windowRef.current?.focus({ preventScroll: true }), []);
  useEffect(() => {
    if (contentRef.current) contentRef.current.scrollTop = 0;
  }, [shown?.id]);

  const open = (id: SettingsPageId) => {
    setSearch("");
    onPage(id);
  };

  const wanted = search.trim().toLocaleLowerCase();
  const found = wanted
    ? pages.flatMap(({ id, label, finds }) => [label, ...finds].filter((text) => text.toLocaleLowerCase().includes(wanted)).map((text) => ({ id, label, text })))
    : [];

  const row = (active: boolean) =>
    `flex w-full items-center gap-3 text-left transition ${phone ? "min-h-[54px] border-t border-slate-100 px-4 py-2 first:border-t-0 active:bg-slate-50" : "min-h-[44px] rounded-xl px-3 py-2"} ${
      active ? "bg-[var(--accent-100)] font-bold text-[var(--accent-700)]" : `text-slate-700 ${phone ? "" : "hover:bg-slate-100"}`
    }`;
  const card = phone ? "mb-4 overflow-hidden rounded-2xl bg-white shadow-sm" : "mb-3 space-y-0.5";

  const pageRow = ({ id, label, value }: SettingsPage) => (
    <button key={id} type="button" className={row(!phone && shown?.id === id)} aria-current={!phone && shown?.id === id ? "page" : undefined} onClick={() => open(id)}>
      <Icon name={id as Exclude<SettingsPageId, "profile">} className={`h-[22px] w-[22px] ${phone ? "text-[var(--accent-700)]" : ""}`} />
      <span className={`min-w-0 flex-1 text-[15px] ${phone ? "" : "truncate"}`}>{label}</span>
      {phone && value ? <span className="max-w-[45%] truncate text-[14px] text-slate-500">{value}</span> : null}
      {phone ? <Icon name="open" className="h-[18px] w-[18px] text-slate-400" /> : null}
    </button>
  );
  const group = (ids: SettingsPageId[]) => <div className={card}>{pages.filter(({ id }) => ids.includes(id)).map(pageRow)}</div>;

  const closeButton = (
    <button type="button" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-600 transition hover:bg-slate-200" onClick={onClose} aria-label={t("Close settings")}>
      <Icon name="close" className="h-[18px] w-[18px]" />
    </button>
  );

  const list = (
    <div className={`flex min-h-0 flex-col ${phone ? "flex-1" : "w-[264px] shrink-0 border-r border-slate-200 bg-white"}`}>
      <h2 className={`shrink-0 text-slate-900 ${phone ? "px-5 pb-3 pt-5 text-[25px] font-semibold tracking-tight" : "px-5 pb-3 pt-5 text-[21px] font-bold"}`}>{t("Settings")}</h2>
      <div className={`relative mb-3 shrink-0 ${phone ? "mx-4" : "mx-3"}`}>
        <Icon name="search" className="pointer-events-none absolute left-3 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-slate-400" />
        <input
          type="text"
          className={`w-full rounded-xl border border-slate-200 bg-white py-2 pl-10 pr-3 outline-none focus:border-[var(--accent-400)] ${phone ? "text-[16px]" : "text-[14px]"}`}
          placeholder={t("Search settings")}
          aria-label={t("Search settings")}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      </div>

      <div className={`min-h-0 flex-1 overflow-y-auto ${phone ? "px-4 pb-[var(--below-tab-bar)]" : "px-3 pb-3"}`}>
        {wanted ? (
          <div className={card}>
            {found.map(({ id, label, text }) => (
              <button key={id + text} type="button" className={row(false)} onClick={() => open(id)}>
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px]">{text}</span>
                  {text === label ? null : <span className="block text-[13px] text-slate-500">{label}</span>}
                </span>
              </button>
            ))}
            {found.length ? null : <p className="px-4 py-3 text-[14px] text-slate-500">{t("Nothing found.")}</p>}
          </div>
        ) : (
          <>
            <button
              type="button"
              className={`mb-4 flex w-full items-center gap-3 rounded-2xl text-left transition ${phone ? "bg-white p-4 shadow-sm" : `p-3 ${shown?.id === "profile" ? "bg-[var(--accent-100)]" : "bg-slate-50 hover:bg-slate-100"}`}`}
              onClick={() => open("profile")}
              aria-current={!phone && shown?.id === "profile" ? "page" : undefined}
            >
              {avatar}
              <span className="min-w-0 flex-1">
                <span className={`block truncate font-bold text-slate-900 ${phone ? "text-[18px]" : "text-[15px]"}`}>{name}</span>
                <span className="block truncate text-[13px] text-slate-500">{email}</span>
              </span>
              {phone ? <Icon name="open" className="h-[18px] w-[18px] text-slate-400" /> : null}
            </button>
            {group(["account", "privacy"])}
            {group(["appearance", "chats", "notifications", "language"])}
            {group(["app"])}
            <div className={card}>
              <button type="button" className={`${row(false)} !text-rose-600`} onClick={onSignOut}>
                <Icon name="signOut" />
                <span className="text-[15px]">{t("Sign out")}</span>
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );

  const content = shown ? (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className={`flex shrink-0 items-center gap-1 ${phone ? "px-2 pb-2 pt-3" : "justify-between px-6 pb-3 pt-4"}`}>
        {phone ? (
          <button type="button" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-slate-700 active:bg-slate-200" onClick={() => onPage(null)} aria-label={t("Back")}>
            <Icon name="back" className="h-6 w-6" />
          </button>
        ) : null}
        <h2 className="min-w-0 truncate text-[19px] font-bold text-slate-900">{shown.label}</h2>
        {phone ? null : closeButton}
      </div>
      <div ref={contentRef} className={`min-h-0 flex-1 overflow-y-auto pt-1 ${phone ? "px-4 pb-[max(24px,env(safe-area-inset-bottom))]" : "px-6 pb-6"}`}>{shown.content}</div>
    </div>
  ) : null;

  if (phone) {
    return (
      <div
        ref={windowRef}
        role="dialog"
        aria-label={t("Settings")}
        tabIndex={-1}
        // The menu bar has z-30 too and comes later: it lies above the list and below a page.
        className={`fixed inset-0 flex flex-col bg-ground pt-[env(safe-area-inset-top)] outline-none ${shown ? "z-40" : "z-30"}`}
      >
        <div key={shown?.id || "list"} className={`flex min-h-0 flex-1 flex-col ${shown ? "settings-page-in" : ""}`}>{content || list}</div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4">
      <div ref={windowRef} role="dialog" aria-modal="true" aria-label={t("Settings")} tabIndex={-1} className="flex h-[min(680px,100%)] w-full max-w-[900px] overflow-hidden rounded-3xl bg-ground shadow-2xl outline-none">
        {list}
        {content}
      </div>
    </div>
  );
}
