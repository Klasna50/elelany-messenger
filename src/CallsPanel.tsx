import type { ReactNode } from "react";
import { CallPhoneIcon, CallVideoIcon } from "./callIcons";
import { callText, shortTimeText, isMissedCall, type CallEntry } from "./calls";
import { t } from "./language";

/** The Calls page of the phone's main screen. */
export function CallsPanel<Chat extends { displayName: string }>({
  rows,
  failed,
  calling,
  renderAvatar,
  onOpenChat,
  onCall,
}: {
  /** Newest first. Null until they are loaded. */
  rows: Array<{ call: CallEntry; chat: Chat }> | null;
  failed: boolean;
  calling: boolean;
  renderAvatar: (chat: Chat) => ReactNode;
  onOpenChat: (chat: Chat) => void;
  onCall: (chat: Chat, mode: CallEntry["mode"]) => void;
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col md:hidden">
      <h1 className="px-5 pb-3 pt-5 text-[25px] font-semibold tracking-tight text-slate-900">{t("Calls")}</h1>

      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-4 pb-[var(--below-tab-bar)]">
        {rows?.map(({ call, chat }) => (
          <div key={call.id} className="flex items-center rounded-2xl bg-white pr-2 shadow-sm">
            <button type="button" className="flex min-w-0 flex-1 items-center gap-3 px-3 py-3 text-left" onClick={() => onOpenChat(chat)}>
              {renderAvatar(chat)}
              <span className="min-w-0 flex-1">
                <span className={`block truncate text-[15px] font-medium ${isMissedCall(call) ? "text-rose-600" : "text-slate-800"}`}>{chat.displayName}</span>
                <span className="mt-0.5 flex items-center gap-1 text-[14px] text-slate-500">
                  <svg viewBox="0 0 24 24" aria-hidden="true" className={`h-4 w-4 shrink-0 ${isMissedCall(call) ? "text-rose-500" : "text-slate-400"}`} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d={call.outgoing ? "M7 17 17 7M9 7h8v8" : "M17 7 7 17M15 17H7V9"} />
                  </svg>
                  <span className="truncate">{callText(call)}</span>
                </span>
              </span>
              <span className="shrink-0 text-[13px] text-slate-400">{shortTimeText(call.startedAt)}</span>
            </button>
            <button
              type="button"
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[var(--accent-700)] disabled:opacity-40"
              onClick={() => onCall(chat, call.mode)}
              disabled={calling}
              aria-label={call.mode === "video" ? t("Video call {name}", { name: chat.displayName }) : t("Voice call {name}", { name: chat.displayName })}
            >
              {call.mode === "video" ? <CallVideoIcon /> : <CallPhoneIcon />}
            </button>
          </div>
        ))}

        {rows?.length ? null : (
          <div className="rounded-2xl bg-white p-4 text-[15px] text-slate-500">
            {rows
              ? t("No calls yet. Open a chat and tap the phone or the camera at the top.")
              : failed
                ? t("The calls could not be loaded. Please check your connection.")
                : t("Loading calls…")}
          </div>
        )}
      </div>
    </div>
  );
}
