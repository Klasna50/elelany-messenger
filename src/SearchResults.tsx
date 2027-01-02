import { useEffect, useState, type ReactNode } from "react";
import { shortTimeText } from "./calls";
import { t } from "./language";
import { supabase } from "./supabaseClient";
import type { MessageRow, Profile } from "./types";

const HEADING = "px-3 pb-1 pt-3 text-[13px] font-bold text-slate-500 first:pt-0";
const ROW = "flex w-full cursor-default items-center gap-3 rounded-2xl bg-white px-3 py-2.5 text-left shadow-sm transition hover:bg-slate-50";
const WAIT_MS = 250;
const MOST_MESSAGES = 60;

type Chat = { conversation: { id: string }; displayName: string };

/** The words around the place where the search was found. */
function around(text: string, wanted: string) {
  const line = text.replace(/\s+/g, " ").trim();
  const at = line.toLowerCase().indexOf(wanted.toLowerCase());
  if (at < 0) return { before: line, hit: "", after: "" };
  const from = at > 24 ? line.indexOf(" ", at - 24) + 1 : 0;
  const start = from > at ? at : from;
  return { before: `${start ? "…" : ""}${line.slice(start, at)}`, hit: line.slice(at, at + wanted.length), after: line.slice(at + wanted.length) };
}

function Found({ text, wanted }: { text: string; wanted: string }) {
  const { before, hit, after } = around(text, wanted);
  return <>{before}{hit ? <mark className="rounded-sm bg-[var(--accent-200)] text-inherit">{hit}</mark> : null}{after}</>;
}

/** What the search above the chat list finds: chats and people by name, and messages by their words. */
export function SearchResults<Item extends Chat>({
  search,
  chats,
  contacts,
  currentUserId,
  renderChatAvatar,
  renderContactAvatar,
  onChat,
  onContact,
  onMessage,
}: {
  search: string;
  /** All chats in the list. Messages of others are not shown. */
  chats: Item[];
  contacts: Profile[];
  currentUserId: string;
  renderChatAvatar: (chat: Item) => ReactNode;
  renderContactAvatar: (contact: Profile) => ReactNode;
  onChat: (chat: Item) => void;
  onContact: (contact: Profile) => void;
  onMessage: (chat: Item, messageId: string) => void;
}) {
  const wanted = search.trim();
  const [found, setFound] = useState<{ wanted: string; messages: MessageRow[]; failed?: boolean }>({ wanted: "", messages: [] });

  useEffect(() => {
    let isCurrent = true;
    const timer = window.setTimeout(async () => {
      const { data, error } = await supabase
        .from("messages")
        .select("*, profiles!messages_sender_id_fkey(display_name, avatar_url)")
        // "%" and "_" stand for anything there, unless they are marked.
        .ilike("body_text", `%${wanted.replace(/[\\%_]/g, "\\$&")}%`)
        .order("created_at", { ascending: false })
        .limit(MOST_MESSAGES);
      if (!isCurrent) return;
      if (error) console.error("Search failed", error);
      setFound({ wanted, messages: (data || []) as unknown as MessageRow[], failed: Boolean(error) });
    }, WAIT_MS);
    return () => {
      isCurrent = false;
      window.clearTimeout(timer);
    };
  }, [wanted]);

  const has = (name: string | null | undefined) => Boolean(name?.toLocaleLowerCase().includes(wanted.toLocaleLowerCase()));
  const chatsFound = chats.filter((chat) => has(chat.displayName));
  const contactsFound = contacts.filter((contact) => has(contact.display_name));
  const messagesFound = found.messages.flatMap((message) => {
    const chat = chats.find((item) => item.conversation.id === message.conversation_id);
    return chat && has(message.body_text) ? [{ chat, message }] : [];
  });
  const searching = found.wanted !== wanted;
  const nothing = !chatsFound.length && !contactsFound.length && !messagesFound.length;

  return (
    <div role="region" aria-label={t("Search results")}>
      {chatsFound.length ? <h2 className={HEADING}>{t("Chats")}</h2> : null}
      <div className="space-y-2">
        {chatsFound.map((chat) => (
          <button key={chat.conversation.id} type="button" className={ROW} onClick={() => onChat(chat)}>
            {renderChatAvatar(chat)}
            <span className="min-w-0 truncate text-[16px] font-bold text-slate-900"><Found text={chat.displayName} wanted={wanted} /></span>
          </button>
        ))}
      </div>

      {contactsFound.length ? <h2 className={HEADING}>{t("Contacts")}</h2> : null}
      <div className="space-y-2">
        {contactsFound.map((contact) => (
          <button key={contact.id} type="button" className={ROW} onClick={() => onContact(contact)}>
            {renderContactAvatar(contact)}
            <span className="min-w-0 truncate text-[16px] font-medium text-slate-800"><Found text={contact.display_name || t("User")} wanted={wanted} /></span>
          </button>
        ))}
      </div>

      {messagesFound.length ? <h2 className={HEADING}>{t("Found in messages")}</h2> : null}
      <div className="space-y-2">
        {messagesFound.map(({ chat, message }) => (
          <button key={message.id} type="button" className={ROW} onClick={() => onMessage(chat, String(message.id))}>
            {renderChatAvatar(chat)}
            <span className="min-w-0 flex-1">
              <span className="flex items-baseline justify-between gap-2">
                <span className="truncate text-[15px] font-bold text-slate-900">{chat.displayName}</span>
                <span className="shrink-0 text-[12px] text-slate-500">{shortTimeText(message.created_at)}</span>
              </span>
              <span className="line-clamp-2 text-[14px] leading-snug text-slate-600 [overflow-wrap:anywhere]">
                {message.sender_id === currentUserId ? t("You") : message.profiles?.display_name || t("User")}: <Found text={message.body_text} wanted={wanted} />
              </span>
            </span>
          </button>
        ))}
      </div>

      {nothing || found.failed ? (
        <p role="status" className="rounded-2xl bg-white p-4 text-[15px] text-slate-600">
          {searching ? t("Searching…") : found.failed ? t("Messages could not be searched. Please try again.") : t("Nothing found.")}
        </p>
      ) : null}
    </div>
  );
}
