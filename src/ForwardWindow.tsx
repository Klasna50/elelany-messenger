import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { t } from "./language";
import { usePressOutside } from "./pressOutside";

export type ForwardTarget = { id: string; name: string; detail: string; avatar: ReactNode };

/** As in WhatsApp. */
const MOST = 5;

function Row({ target, chosen, blocked, onToggle }: { target: ForwardTarget; chosen: boolean; blocked: boolean; onToggle: () => void }) {
  return (
    <button type="button" role="checkbox" aria-checked={chosen} disabled={blocked} onClick={onToggle} className="flex w-full items-center gap-3 px-4 py-2 text-left transition hover:bg-shade/5 disabled:opacity-40">
      <span className={`flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full border-[1.5px] transition ${chosen ? "border-transparent bg-[var(--accent-500)] text-white" : "border-slate-300"}`}>
        {chosen ? <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12.500l4.500 4.500L19 7.500" /></svg> : null}
      </span>
      {target.avatar}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[16px] font-semibold text-slate-800">{target.name}</span>
        {target.detail ? <span className="block truncate text-[13px] text-slate-500">{target.detail}</span> : null}
      </span>
    </button>
  );
}

/** Chooses up to five chats, groups and contacts to forward a message to. */
export function ForwardWindow({ preview, chats, contacts, onSend, onClose }: {
  preview: ReactNode;
  chats: ForwardTarget[];
  /** People without a chat so far. */
  contacts: ForwardTarget[];
  /** Answers with what went wrong, or "". */
  onSend: (ids: string[]) => Promise<string>;
  onClose: () => void;
}) {
  const windowRef = useRef<HTMLDivElement | null>(null);
  const [search, setSearch] = useState("");
  const [chosen, setChosen] = useState<string[]>([]);
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState("");
  usePressOutside(true, (target) => windowRef.current?.contains(target), onClose);

  useEffect(() => {
    windowRef.current?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  const words = search.trim().toLocaleLowerCase();
  const sections = useMemo(
    () =>
      [
        { title: t("Recent chats"), targets: chats },
        { title: t("Contacts"), targets: contacts },
      ]
        .map((section) => ({ ...section, targets: section.targets.filter(({ name }) => name.toLocaleLowerCase().includes(words)) }))
        .filter(({ targets }) => targets.length),
    [chats, contacts, words]
  );
  const names = [...chats, ...contacts].filter(({ id }) => chosen.includes(id)).map(({ name }) => name);

  const send = async () => {
    if (!chosen.length || sending) return;
    setSending(true);
    setProblem("");
    const wrong = await onSend(chosen);
    setSending(false);
    setProblem(wrong);
  };

  return (
    <div className="forward-overlay fixed inset-0 z-40 flex items-end justify-center bg-slate-900/30 md:items-center md:p-4">
      <div
        ref={windowRef}
        role="dialog"
        aria-modal="true"
        aria-label={t("Forward to")}
        tabIndex={-1}
        className="forward-window flex h-[calc(100%-max(24px,env(safe-area-inset-top)))] w-full flex-col overflow-hidden rounded-t-3xl bg-white outline-none md:h-[min(680px,90vh)] md:max-w-[440px] md:rounded-3xl md:shadow-2xl"
      >
        <div className="grid shrink-0 grid-cols-[1fr_auto_1fr] items-center px-3 pb-1 pt-3">
          <button type="button" onClick={onClose} className="justify-self-start rounded-xl px-2 py-2 text-[16px] text-slate-600 transition hover:bg-shade/5">{t("Cancel")}</button>
          <div className="text-[17px] font-bold text-slate-900">{t("Forward to")}</div>
        </div>
        <div className="shrink-0 px-4 pb-2 pt-1">
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={t("Search")}
            aria-label={t("Search")}
            className="h-10 w-full rounded-xl bg-slate-100 px-3.5 text-[16px] text-slate-800 outline-none placeholder:text-slate-500"
          />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-2">
          {sections.map(({ title, targets }) => (
            <section key={title}>
              <h3 className="px-4 pb-1 pt-3 text-[13px] font-bold text-slate-500">{title}</h3>
              {targets.map((target) => (
                <Row
                  key={target.id}
                  target={target}
                  chosen={chosen.includes(target.id)}
                  blocked={sending || (chosen.length >= MOST && !chosen.includes(target.id))}
                  onToggle={() => setChosen((current) => (current.includes(target.id) ? current.filter((id) => id !== target.id) : [...current, target.id]))}
                />
              ))}
            </section>
          ))}
          {sections.length ? null : <div className="px-4 py-10 text-center text-[15px] text-slate-500">{t("No chats available.")}</div>}
        </div>
        <div className="shrink-0 border-t border-slate-200 bg-ground px-4 pt-3" style={{ paddingBottom: "max(12px, var(--phone-bottom, 0px))" }}>
          {problem ? <div role="alert" className="mb-2 text-[14px] text-rose-600">{problem}</div> : null}
          <div className="flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <div className="truncate text-[15px] font-semibold text-slate-800">{names.length ? names.join(", ") : t("Choose up to {count} chats", { count: MOST })}</div>
              <div className="truncate text-[13px] text-slate-500">{preview}</div>
            </div>
            <button
              type="button"
              aria-label={t("Send")}
              title={t("Send")}
              disabled={!chosen.length || sending}
              onClick={() => void send()}
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[var(--accent-500)] text-white shadow transition disabled:bg-slate-300"
            >
              {sending ? (
                <span className="h-5 w-5 animate-spin rounded-full border-2 border-white border-t-transparent" />
              ) : (
                <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true"><path d="M3.500 20.500 21.500 12 3.500 3.500l2.300 7L14 12l-8.200 1.500z" /></svg>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
