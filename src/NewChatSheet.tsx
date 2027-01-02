import { useEffect, useRef, useState, type ReactNode } from "react";
import { t } from "./language";
import { usePressOutside } from "./pressOutside";
import type { Profile } from "./types";

export type NewChatPage = "start" | "contact" | "group";

const ICONS = {
  contact: "M3 20c0-3.800 3-6.300 7-6.300s7 2.500 7 6.300M10 3.500a3.800 3.800 0 1 0 0 7.600 3.800 3.800 0 0 0 0-7.600zM19 8v6M16 11h6",
  group: "M2.500 20c0-3.600 2.900-6 6.500-6s6.500 2.400 6.500 6M9 4.500a3.500 3.500 0 1 0 0 7 3.500 3.500 0 0 0 0-7zM15.500 4.800a3.500 3.500 0 0 1 0 6.400M17.500 14.400c2.400.7 4 2.800 4 5.600",
  back: "M15 5l-7 7 7 7",
  close: "M6 6l12 12M18 6L6 18",
  open: "M9 6l6 6-6 6",
};

function Icon({ name, className = "h-[22px] w-[22px]" }: { name: keyof typeof ICONS; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={`shrink-0 ${className}`} fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round">
      <path d={ICONS[name]} />
    </svg>
  );
}

/** What the "+" on a phone opens, as in WhatsApp: it comes up from the bottom and can be pulled down again. */
export function NewChatSheet({
  page,
  contacts,
  canStartGroups = true,
  addContact,
  createGroup,
  renderAvatar,
  onPage,
  onContact,
  onClose,
}: {
  page: NewChatPage;
  contacts: Profile[];
  canStartGroups?: boolean;
  /** Null where nobody can be added this way. */
  addContact: ReactNode | null;
  createGroup: ReactNode;
  renderAvatar: (contact: Profile) => ReactNode;
  onPage: (page: NewChatPage) => void;
  onContact: (contact: Profile) => void;
  onClose: () => void;
}) {
  const [search, setSearch] = useState("");
  const [leaving, setLeaving] = useState(false);
  const sheetRef = useRef<HTMLDivElement>(null);
  const pullRef = useRef<{ y: number; time: number } | null>(null);

  const close = () => {
    if (sheetRef.current) sheetRef.current.style.transition = "";
    (document.activeElement as HTMLElement | null)?.blur();
    setLeaving(true);
  };
  usePressOutside(!leaving, (target) => sheetRef.current?.contains(target), close);
  // Android's back button leads to the first page before it closes the window.
  usePressOutside(page !== "start" && !leaving, () => true, () => onPage("start"));

  useEffect(() => sheetRef.current?.focus({ preventScroll: true }), [page]);
  useEffect(() => {
    if (!leaving) return;
    const timer = window.setTimeout(onClose, 230);
    return () => window.clearTimeout(timer);
  }, [leaving]);

  const pullTo = (y: number | null) => {
    const sheet = sheetRef.current;
    if (!sheet) return;
    sheet.style.transition = y === null ? "" : "none";
    sheet.style.transform = y ? `translateY(${y}px)` : "";
  };
  const wanted = search.trim().toLocaleLowerCase();
  const shown = contacts.filter((contact) => (contact.display_name || t("User")).toLocaleLowerCase().includes(wanted));
  const title = page === "contact" ? t("Add contact") : page === "group" ? t("Create group") : t("New chat");
  const roundButton = "flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-slate-700 active:bg-slate-200";

  const choice = (to: "contact" | "group", label: string) => (
    <button type="button" className="flex min-h-[58px] w-full items-center gap-3 border-t border-slate-100 px-4 text-left first:border-t-0 active:bg-slate-50" onClick={() => onPage(to)}>
      <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--accent-100)] text-[var(--accent-700)]"><Icon name={to} /></span>
      <span className="min-w-0 flex-1 text-[16px] font-semibold text-slate-800">{label}</span>
      <Icon name="open" className="h-[18px] w-[18px] text-slate-400" />
    </button>
  );

  return (
    <div className="new-chat fixed inset-x-0 top-0 z-50 h-[var(--screen-height)] overflow-hidden" data-leaving={leaving || undefined}>
      <div className="new-chat-shade absolute inset-0 bg-slate-950/40" />
      <div
        ref={sheetRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        className="new-chat-sheet absolute inset-x-0 bottom-0 top-[calc(env(safe-area-inset-top)+14px)] flex flex-col rounded-t-[26px] bg-ground shadow-2xl outline-none"
      >
        <div
          className="flex shrink-0 touch-none items-center gap-1 px-2 pb-2 pt-3"
          onPointerDown={(event) => {
            if ((event.target as Element).closest("button")) return;
            pullRef.current = { y: event.clientY, time: event.timeStamp };
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerMove={(event) => pullRef.current && pullTo(Math.max(0, event.clientY - pullRef.current.y))}
          onPointerUp={(event) => {
            const start = pullRef.current;
            pullRef.current = null;
            if (!start) return;
            const way = event.clientY - start.y;
            if (way > 110 || (way > 30 && way / (event.timeStamp - start.time) > 0.5)) close();
            else pullTo(null);
          }}
          onPointerCancel={() => {
            pullRef.current = null;
            pullTo(null);
          }}
        >
          {page === "start" ? <span className="h-11 w-11" /> : (
            <button type="button" className={roundButton} onClick={() => onPage("start")} aria-label={t("Back")}><Icon name="back" className="h-6 w-6" /></button>
          )}
          <h2 className="min-w-0 flex-1 truncate text-center text-[18px] font-bold text-slate-900">{title}</h2>
          <button type="button" className={roundButton} onClick={close} aria-label={t("Close")}><Icon name="close" /></button>
        </div>

        <div key={page} className={`min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-[max(24px,var(--phone-bottom))] ${page === "start" ? "" : "settings-page-in"}`}>
          {page === "contact" ? addContact : page === "group" ? createGroup : (
            <>
              <input
                className="mb-4 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-[16px] outline-none focus:border-[var(--accent-400)]"
                placeholder={t("Search contacts")}
                aria-label={t("Search contacts")}
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
              {wanted || (!addContact && !canStartGroups) ? null : (
                <div className="mb-5 overflow-hidden rounded-2xl bg-white shadow-sm">
                  {addContact ? choice("contact", t("Add contact")) : null}
                  {canStartGroups ? choice("group", t("Create group")) : null}
                </div>
              )}
              {shown.length ? (
                <>
                  <h3 className="mb-2 px-1 text-[14px] font-bold text-slate-600">{t("Contacts")}</h3>
                  <div className="overflow-hidden rounded-2xl bg-white shadow-sm">
                    {shown.map((contact) => (
                      <button key={contact.id} type="button" className="flex min-h-[58px] w-full items-center gap-3 border-t border-slate-100 px-4 py-2 text-left first:border-t-0 active:bg-slate-50" onClick={() => onContact(contact)}>
                        {renderAvatar(contact)}
                        <span className="min-w-0 truncate text-[16px] text-slate-800">{contact.display_name || t("User")}</span>
                      </button>
                    ))}
                  </div>
                </>
              ) : (
                <p className="px-1 text-[15px] text-slate-600">{contacts.length ? t("Nobody with that name.") : t("No contacts yet. Add somebody with their email address.")}</p>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
