import { useMemo, type ReactNode } from "react";
import { CallPhoneIcon, CallVideoIcon } from "./callIcons";
import { t } from "./language";
import type { Profile } from "./types";

const CALL_BUTTON = "inline-flex h-11 w-10 shrink-0 items-center justify-center rounded-full text-[var(--accent-700)] transition hover:bg-[var(--accent-50)] disabled:opacity-40";
const HEADING = "px-3 pb-1 pt-2 text-[12px] font-bold text-slate-400";

const nameOf = (contact: Profile) => contact.display_name?.trim() || t("User");

/** The heading a name stands under. Names that start with a digit or an emoji share "#". */
const headingOf = (contact: Profile) => {
  const first = [...nameOf(contact)][0];
  return /\p{L}/u.test(first) ? first.toLocaleUpperCase() : "#";
};

/** Everybody the user shares a chat or a group with, from A to Z. */
export function ContactsList({
  contacts,
  waiting,
  search,
  activeId,
  calling,
  isOnline,
  renderAvatar,
  onOpen,
  onCall,
}: {
  /** Sorted by name. */
  contacts: Profile[];
  /** People who have not answered the user's request yet. */
  waiting: Array<{ id: string; profile: Profile | null }>;
  search: string;
  /** Whose chat is open beside the list. */
  activeId?: string;
  calling: boolean;
  isOnline: (contact: Profile) => boolean;
  renderAvatar: (contact: Profile | null, showPresence: boolean) => ReactNode;
  onOpen: (contact: Profile) => void;
  onCall: (contact: Profile, mode: "voice" | "video") => void;
}) {
  const sections = useMemo(() => {
    const byHeading = new Map<string, Profile[]>();
    const wanted = search.trim().toLowerCase();
    for (const contact of contacts) {
      if (!nameOf(contact).toLowerCase().includes(wanted)) continue;
      const heading = headingOf(contact);
      byHeading.set(heading, [...(byHeading.get(heading) || []), contact]);
    }
    return [...byHeading];
  }, [contacts, search]);

  return (
    <>
      {sections.map(([heading, people]) => (
        <section key={heading}>
          <h2 className={HEADING}>{heading}</h2>
          <div className="space-y-2">
            {people.map((contact) => (
              <div key={contact.id} className={`flex items-center rounded-2xl pr-2 shadow-sm ${contact.id === activeId ? "bg-[var(--accent-100)]" : "bg-white"}`}>
                <button type="button" className="flex min-w-0 flex-1 cursor-default items-center gap-3 px-3 py-2.5 text-left" onClick={() => onOpen(contact)}>
                  {renderAvatar(contact, true)}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-medium text-slate-800">{nameOf(contact)}</span>
                    <span className="mt-0.5 block truncate text-[13px] text-slate-500">{isOnline(contact) ? t("Online") : t("Offline")}</span>
                  </span>
                </button>
                <button type="button" className={CALL_BUTTON} disabled={calling} onClick={() => onCall(contact, "voice")} aria-label={t("Voice call {name}", { name: nameOf(contact) })}>
                  <CallPhoneIcon />
                </button>
                <button type="button" className={CALL_BUTTON} disabled={calling} onClick={() => onCall(contact, "video")} aria-label={t("Video call {name}", { name: nameOf(contact) })}>
                  <CallVideoIcon />
                </button>
              </div>
            ))}
          </div>
        </section>
      ))}

      {sections.length ? null : (
        <div className="rounded-2xl bg-white p-4 text-[15px] text-slate-500">
          {contacts.length ? t("Nobody with that name.") : t("No contacts yet. Add somebody with their email address.")}
        </div>
      )}

      {waiting.length && !search.trim() ? (
        <section>
          <h2 className={`${HEADING} pt-4`}>{t("Waiting for a reply")}</h2>
          <div className="space-y-2">
            {waiting.map(({ id, profile }) => (
              <div key={id} className="flex items-center gap-3 rounded-2xl bg-white/60 px-3 py-2.5 text-[15px] text-slate-500">
                {renderAvatar(profile, false)}
                <span className="min-w-0 truncate">{profile ? nameOf(profile) : t("User")}</span>
              </div>
            ))}
          </div>
        </section>
      ) : null}
    </>
  );
}
