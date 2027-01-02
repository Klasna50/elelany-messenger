import { useEffect, useRef, useState, type ReactNode } from "react";
import { BubbleCopy } from "./BubbleCopy";
import { dayText, timeText } from "./chatDays";
import { t } from "./language";
import { useReceipts, type Receipt } from "./messageReceipts";
import { usePressOutside } from "./pressOutside";
import { useSwipeToClose } from "./swipeToClose";
import type { MessageRow, Profile } from "./types";

/** The step in the browser's history, so that going back closes this page and not the chat. */
export const INFO_STEP = "elelanyInfo";

const when = (at: string) => `${dayText(at)}, ${timeText(at)}`;
const byTime = (key: "readAt" | "deliveredAt") => (a: Receipt, b: Receipt) => String(b[key] || "").localeCompare(String(a[key] || ""));

/** "Info" of a sent message: when it was delivered and when it was read, in a group for each person. */
export function MessageInfo({
  message,
  bubble,
  members,
  inGroup,
  news,
  renderTicks,
  renderAvatar,
  onClose,
}: {
  message: MessageRow;
  /** The message in the chat. */
  bubble: HTMLElement;
  /** Everybody in the chat but the sender. */
  members: Profile[];
  inGroup: boolean;
  news: string;
  renderTicks: (status: "sent" | "delivered" | "read") => ReactNode;
  renderAvatar: (person: Profile) => ReactNode;
  onClose: () => void;
}) {
  const [width] = useState(() => bubble.getBoundingClientRect().width);
  const windowRef = useRef<HTMLDivElement | null>(null);
  const receipts = useReceipts(message, members, news);
  usePressOutside(true, (target) => windowRef.current?.contains(target), onClose);
  const { leave, finger } = useSwipeToClose(windowRef, onClose);

  useEffect(() => {
    windowRef.current?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      leave();
    };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("popstate", onClose);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("popstate", onClose);
    };
  }, []);

  const read = (receipts || []).filter((entry) => entry.readAt).sort(byTime("readAt"));
  const arrived = (receipts || []).filter((entry) => !entry.readAt && entry.isDelivered).sort(byTime("deliveredAt"));
  const waiting = (receipts || []).length - read.length - arrived.length;
  const only = receipts?.[0];
  const delivered = (entry: Receipt) => (entry.deliveredAt ? when(entry.deliveredAt) : t("Time not known"));

  const line = (status: "sent" | "delivered" | "read", label: string, value: string) => (
    <div className="flex min-h-[58px] items-center gap-3 border-t border-slate-100 px-4 py-2 first:border-t-0">
      <span className="text-slate-500">{renderTicks(status)}</span>
      <span className="flex-1 text-[16px] text-slate-800">{label}</span>
      <span className="text-[14px] text-slate-500" data-receipt={status}>{value}</span>
    </div>
  );

  const list = (status: "delivered" | "read", title: string, entries: Receipt[], value: (entry: Receipt) => string, left: number) => (
    <section className="overflow-hidden rounded-2xl bg-white shadow-sm" data-receipts={status}>
      <h3 className="flex items-center gap-2 px-4 pb-1.5 pt-3 text-[13px] font-bold text-slate-500">
        <span className="flex-1">{title}</span>
        {renderTicks(status)}
      </h3>
      {entries.map((entry) => (
        <div key={entry.person.id} className="flex min-h-[56px] items-center gap-3 border-t border-slate-100 px-4 py-2">
          {renderAvatar(entry.person)}
          <span className="min-w-0 flex-1 truncate text-[16px] text-slate-800">{entry.person.display_name || t("User")}</span>
          <span className="shrink-0 text-[14px] text-slate-500">{value(entry)}</span>
        </div>
      ))}
      {left ? <div className="border-t border-slate-100 px-4 py-3 text-[14px] text-slate-500">{t("{count} remaining", { count: left })}</div> : null}
      {!left && !entries.length ? <div className="border-t border-slate-100 px-4 py-3 text-[14px] text-slate-500">—</div> : null}
    </section>
  );

  return (
    <div className="message-info-overlay fixed inset-0 z-40 flex md:bg-slate-900/20 md:items-center md:justify-center md:p-4">
      <div
        ref={windowRef}
        role="dialog"
        aria-modal="true"
        aria-label={t("Message info")}
        tabIndex={-1}
        {...finger}
        className="message-info flex touch-pan-y w-full flex-col overflow-hidden bg-ground shadow-2xl outline-none md:max-h-[86vh] md:max-w-[460px] md:rounded-3xl md:shadow-2xl"
      >
        <div className="flex shrink-0 items-center gap-1 border-b border-slate-200 bg-white px-1.5 pb-2 md:px-3 md:pt-2" style={{ paddingTop: "max(8px, env(safe-area-inset-top))" }}>
          <button type="button" aria-label={t("Back")} title={t("Back")} onClick={leave} className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-800 transition hover:bg-shade/5">
            <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
          </button>
          <div className="text-[18px] font-semibold text-slate-900">{t("Message info")}</div>
        </div>
        <div className="min-h-0 flex-1 touch-pan-y overflow-y-auto" style={{ paddingBottom: "max(16px, var(--phone-bottom, 0px))" }}>
          <div className="flex justify-end bg-white px-4 py-6">
            <div className="max-h-[260px] overflow-hidden" style={{ width, maxWidth: "100%" }}>
              <BubbleCopy of={bubble} />
            </div>
          </div>
          <div className="space-y-4 p-4">
            {receipts === null ? (
              <div className="rounded-2xl bg-white px-4 py-5 text-center text-[15px] text-slate-500">{t("This could not be loaded. Please try again later.")}</div>
            ) : inGroup ? (
              receipts ? (
                <>
                  {list("read", t("Read by"), read, (entry) => when(entry.readAt!), receipts.length - read.length)}
                  {read.length < receipts.length ? list("delivered", t("Delivered to"), arrived, delivered, waiting) : null}
                </>
              ) : null
            ) : (
              <div className="overflow-hidden rounded-2xl bg-white shadow-sm">
                {line("read", t("Read"), only?.readAt ? when(only.readAt) : "—")}
                {line("delivered", t("Delivered"), only?.isDelivered ? delivered(only) : "—")}
                {line("sent", t("Sent"), when(message.created_at))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
