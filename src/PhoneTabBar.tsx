import type { ReactNode } from "react";
import koala from "./assets/ui/koala-static.png";
import { CallPhoneIcon } from "./callIcons";
import { t } from "./language";

export type PhoneTab = "messages" | "calls" | "contacts";

const TAB = "flex h-[52px] flex-1 flex-col items-center justify-center gap-0.5 rounded-full transition";
const ACTIVE_TAB = "bg-[var(--accent-100)] text-[var(--accent-700)]";

function Tab({ label, badge = 0, active, onClick, children }: { label: string; badge?: number; active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" className={`${TAB} ${active ? ACTIVE_TAB : "text-slate-500 dark:text-slate-600"}`} onClick={onClick} aria-current={active ? "page" : undefined}>
      <span className="relative flex h-6 w-6 items-center justify-center">
        {children}
        {badge > 0 ? (
          <span className="absolute -top-1.5 left-3.5 inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-rose-500 px-1 text-[11px] font-bold leading-none text-white">
            {badge > 99 ? "99+" : badge}
          </span>
        ) : null}
      </span>
      <span className="text-[11px] font-semibold leading-none">{label}</span>
    </button>
  );
}

/** The menu bar that floats at the bottom of the phone's main screen, except while something is typed there. */
export function PhoneTabBar({
  tab,
  unreadMessages,
  missedCalls,
  contactRequests,
  settingsOpen,
  onTab,
  onSettings,
}: {
  tab: PhoneTab;
  unreadMessages: number;
  missedCalls: number;
  contactRequests: number;
  settingsOpen: boolean;
  onTab: (tab: PhoneTab) => void;
  onSettings: () => void;
}) {
  return (
    <nav className="absolute inset-x-6 bottom-[var(--tab-bar-gap)] z-30 flex rounded-full border border-white/70 bg-white/80 p-1 shadow-[0_8px_28px_rgba(15,23,42,0.16)] backdrop-blur-xl dark:border-slate-300 dark:bg-slate-200/90 dark:shadow-[0_8px_28px_rgba(0,0,0,0.5)] md:hidden group-has-[input:focus]/list:hidden">
      <Tab label={t("Messages")} badge={unreadMessages} active={!settingsOpen && tab === "messages"} onClick={() => onTab("messages")}>
        <svg viewBox="0 0 24 24" aria-hidden="true" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round">
          <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
        </svg>
      </Tab>
      <Tab label={t("Calls")} badge={missedCalls} active={!settingsOpen && tab === "calls"} onClick={() => onTab("calls")}>
        <CallPhoneIcon className="h-[23px] w-[23px]" />
      </Tab>
      <Tab label={t("Contacts")} badge={contactRequests} active={!settingsOpen && tab === "contacts"} onClick={() => onTab("contacts")}>
        <svg viewBox="0 0 24 24" aria-hidden="true" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="9" cy="8" r="3.5" />
          <path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M15.5 4.8a3.5 3.5 0 0 1 0 6.4M17.5 14.4c2.4.7 4 2.8 4 5.6" />
        </svg>
      </Tab>
      <button type="button" className={`${TAB} ${settingsOpen ? ACTIVE_TAB : ""}`} onClick={onSettings} aria-label={t("Settings")}>
        <img src={koala} alt="" draggable={false} className={`h-[46px] w-[46px] object-contain ${settingsOpen ? "" : "grayscale"}`} />
      </button>
    </nav>
  );
}
