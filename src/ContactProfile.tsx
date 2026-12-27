import { useEffect, useRef, useState, type ReactNode } from "react";
import { CallPhoneIcon, CallVideoIcon } from "./callIcons";
import { loadContactDetails, type ContactDetails } from "./contactDetails";
import { dateLocale, membersText, t } from "./language";
import { usePressOutside } from "./pressOutside";
import type { Profile } from "./types";

const ACTION = "flex flex-1 flex-col items-center gap-1 rounded-2xl bg-[var(--accent-50)] py-2.5 text-[13px] font-semibold text-[var(--accent-700)] transition hover:bg-[var(--accent-100)] disabled:opacity-40";
const HEADING = "mb-2 text-[13px] font-bold uppercase tracking-[0.16em] text-slate-400";

function Detail({ label, href, children }: { label: string; href?: string; children: string }) {
  return (
    <div className="px-4 py-2.5">
      <dt className="text-[12px] text-slate-500">{label}</dt>
      <dd className="select-text whitespace-pre-wrap text-[15px] text-slate-800 [overflow-wrap:anywhere]">
        {href ? <a href={href} className="text-[var(--accent-700)] underline-offset-2 hover:underline">{children}</a> : children}
      </dd>
    </div>
  );
}

/** The window about one contact. */
export function ContactProfile<Group extends { conversation: { id: string }; displayName: string; members: unknown[] }>({
  contact,
  online,
  groups,
  calling,
  avatar,
  renderGroupAvatar,
  onMessage,
  onCall,
  onOpenGroup,
  onClose,
}: {
  contact: Profile;
  online: boolean;
  /** The groups that both are in. */
  groups: Group[];
  calling: boolean;
  avatar: ReactNode;
  renderGroupAvatar: (group: Group) => ReactNode;
  onMessage: () => void;
  onCall: (mode: "voice" | "video") => void;
  onOpenGroup: (group: Group) => void;
  onClose: () => void;
}) {
  const name = contact.display_name?.trim() || t("User");
  const [details, setDetails] = useState<ContactDetails | null | "loading">("loading");
  const windowRef = useRef<HTMLDivElement>(null);
  usePressOutside(true, (target) => windowRef.current?.contains(target), onClose);

  useEffect(() => {
    let isCurrent = true;
    setDetails("loading");
    void loadContactDetails(contact.id).then((loaded) => isCurrent && setDetails(loaded));
    return () => {
      isCurrent = false;
    };
  }, [contact.id]);

  useEffect(() => windowRef.current?.focus(), []);

  const shown = details === "loading" ? null : details;
  const since = contact.created_at ? new Date(contact.created_at).toLocaleDateString(dateLocale(), { month: "long", year: "numeric" }) : "";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/25 p-4">
      <div ref={windowRef} role="dialog" aria-modal="true" aria-label={t("Profile of {name}", { name })} tabIndex={-1} className="relative flex max-h-[86vh] w-full max-w-[400px] flex-col overflow-hidden rounded-[30px] border border-slate-200 bg-white shadow-2xl outline-none">
        <button type="button" className="absolute right-4 top-4 z-10 flex h-9 w-9 items-center justify-center rounded-full bg-slate-100 text-slate-500 hover:bg-slate-200" onClick={onClose} aria-label={t("Close profile")}>
          ✕
        </button>

        <div className="min-h-0 flex-1 overflow-y-auto p-5 pt-7">
          <div className="flex flex-col items-center text-center">
            {avatar}
            <h2 className="mt-3 max-w-full text-[21px] font-bold text-slate-900 [overflow-wrap:anywhere]">{name}</h2>
            <p className="text-[14px] text-slate-500">{online ? t("Online") : t("Offline")}</p>
          </div>

          <div className="mt-5 flex gap-2">
            <button type="button" className={ACTION} onClick={onMessage}>
              <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
              </svg>
              {t("Message")}
            </button>
            <button type="button" className={ACTION} disabled={calling} onClick={() => onCall("voice")}>
              <CallPhoneIcon />
              {t("Voice call")}
            </button>
            <button type="button" className={ACTION} disabled={calling} onClick={() => onCall("video")}>
              <CallVideoIcon />
              {t("Video call")}
            </button>
          </div>

          <h3 className={`${HEADING} mt-6`}>{t("Contact info")}</h3>
          <dl className="divide-y divide-slate-200/70 rounded-2xl bg-slate-50 py-1">
            {shown?.about ? <Detail label={t("About")}>{shown.about}</Detail> : null}
            {shown?.phone ? <Detail label={t("Phone")} href={`tel:${shown.phone.replace(/[^\d+*#]/g, "")}`}>{shown.phone}</Detail> : null}
            {shown?.email ? <Detail label={t("Email")} href={`mailto:${encodeURIComponent(shown.email)}`}>{shown.email}</Detail> : null}
            {shown && !shown.phone && !shown.email ? <p className="px-4 py-2.5 text-[14px] text-slate-500">{t("{name} has not added a phone number or email.", { name })}</p> : null}
            {details === "loading" ? <p className="px-4 py-2.5 text-[14px] text-slate-500">{t("Loading…")}</p> : null}
            {since ? <Detail label={t("On Elelany since")}>{since}</Detail> : null}
          </dl>

          {groups.length ? (
            <>
              <h3 className={`${HEADING} mt-6`}>{groups.length === 1 ? t("1 group in common") : t("{count} groups in common", { count: groups.length })}</h3>
              <div className="space-y-1">
                {groups.map((group) => (
                  <button key={group.conversation.id} type="button" className="flex w-full items-center gap-3 rounded-2xl px-2 py-2 text-left transition hover:bg-slate-50" onClick={() => onOpenGroup(group)}>
                    {renderGroupAvatar(group)}
                    <span className="min-w-0">
                      <span className="block truncate text-[15px] font-medium text-slate-800">{group.displayName}</span>
                      <span className="block text-[13px] text-slate-500">{membersText(group.members.length)}</span>
                    </span>
                  </button>
                ))}
              </div>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
