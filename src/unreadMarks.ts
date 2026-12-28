import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "./supabaseClient";

/**
 * "Mark as unread" on a chat, the same on all devices of one person.
 *
 * The marks are in the table chat_unread_marks (supabase/unread-marks.sql). Each device also keeps a copy, and
 * `waiting` holds what it could not tell the server yet: without a connection, or before the table exists.
 */
type Saved = { marked: string[]; waiting: Record<string, boolean> };
type MarkRow = { conversation_id: string; unread: boolean };

const storageKey = (userId: string) => `elelany-unread-marks-${userId}`;
// Up to 1.1.69 every device had a list of its own.
const oldStorageKey = (userId: string) => `elelany-manual-unread-chats-${userId}`;

function readSaved(userId: string): Saved {
  try {
    const saved = window.localStorage.getItem(storageKey(userId));
    if (saved) return JSON.parse(saved) as Saved;
    const marked = JSON.parse(window.localStorage.getItem(oldStorageKey(userId)) || "[]") as string[];
    return { marked, waiting: Object.fromEntries(marked.map((chat) => [chat, true])) };
  } catch (error) {
    console.error(error);
    return { marked: [], waiting: {} };
  }
}

// Before unread-marks.sql has been run. Then the marks stay on this device, as they used to.
const isTableMissing = (code?: string) => code === "42P01" || code === "PGRST205";

// Not a member any more, or the chat is gone. Trying again would not help.
const isHopeless = (code?: string) => code === "23503" || code === "42501";

function startUnreadMarks(userId: string, show: (marked: string[]) => void) {
  let { marked, waiting } = readSaved(userId);
  let stopped = false;
  let loaded = false;
  let loading = false;
  let sending = false;
  let changes = 0;
  let retry = 0;
  let channel: ReturnType<typeof supabase.channel> | null = null;

  const keep = () => {
    window.localStorage.setItem(storageKey(userId), JSON.stringify({ marked, waiting }));
    window.localStorage.removeItem(oldStorageKey(userId));
    show(marked);
  };

  const put = (chat: string, unread: boolean) => {
    changes += 1;
    if (marked.includes(chat) !== unread) marked = unread ? [chat, ...marked] : marked.filter((id) => id !== chat);
    keep();
  };

  const tryAgainLater = (code?: string) => {
    window.clearTimeout(retry);
    if (!isTableMissing(code)) retry = window.setTimeout(() => void load(), 30_000);
  };

  // One after the other, or a quick "unread" and "read" could arrive the wrong way round.
  const send = async () => {
    if (sending) return;
    sending = true;
    try {
      for (let chat = Object.keys(waiting)[0]; chat && !stopped; chat = Object.keys(waiting)[0]) {
        const unread = waiting[chat];
        const { error } = unread
          ? await supabase.from("chat_unread_marks").upsert({ user_id: userId, conversation_id: chat, unread })
          : await supabase.from("chat_unread_marks").update({ unread }).eq("user_id", userId).eq("conversation_id", chat);
        if (stopped) return;
        if (error && !isHopeless(error.code)) {
          console.warn("The unread mark is only on this device for now", error);
          tryAgainLater(error.code);
          return;
        }
        changes += 1;
        if (waiting[chat] === unread) delete waiting[chat];
        keep();
      }
    } finally {
      sending = false;
    }
  };

  const load = async () => {
    if (loading) return;
    loading = true;
    try {
      for (let before = -1; before !== changes && !stopped; ) {
        before = changes;
        const { data, error } = await supabase
          .from("chat_unread_marks")
          .select("conversation_id, unread")
          .eq("user_id", userId)
          .eq("unread", true);
        if (stopped) return;
        if (error) {
          console.warn("Unread marks could not be loaded", error);
          tryAgainLater(error.code);
          return;
        }
        if (before !== changes) continue; // this answer may be older than the change
        const known = ((data || []) as MarkRow[]).map((row) => row.conversation_id);
        const added = Object.keys(waiting).filter((chat) => waiting[chat] && !known.includes(chat));
        marked = [...added, ...known.filter((chat) => waiting[chat] !== false)];
        loaded = true;
        keep();
      }
    } finally {
      loading = false;
    }
    if (stopped) return;
    listen();
    void send();
  };

  // A channel of its own, and only once the table has answered: a channel that
  // asks for a table the server does not have brings no changes at all.
  const listen = () => {
    if (channel) return;
    channel = supabase
      .channel(`unread-marks-${userId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "chat_unread_marks", filter: `user_id=eq.${userId}` },
        ({ new: row }) => {
          const { conversation_id: chat, unread } = row as Partial<MarkRow>;
          if (chat && !(chat in waiting)) put(chat, Boolean(unread));
        }
      )
      // What changed during a lost connection is not sent later.
      .subscribe((status) => {
        if (status === "SUBSCRIBED") void load();
      });
  };

  const loadWhenSeen = () => {
    if (document.visibilityState === "visible") void load();
  };
  window.addEventListener("online", loadWhenSeen);
  document.addEventListener("visibilitychange", loadWhenSeen);
  show(marked);
  void load();

  return {
    set(chat: string, unread: boolean) {
      // Opening a chat takes its mark away, which may be one that this device has not heard of yet.
      if (marked.includes(chat) === unread && (loaded || unread)) return;
      waiting[chat] = unread;
      put(chat, unread);
      void send();
    },
    stop() {
      stopped = true;
      window.clearTimeout(retry);
      window.removeEventListener("online", loadWhenSeen);
      document.removeEventListener("visibilitychange", loadWhenSeen);
      if (channel) void supabase.removeChannel(channel);
    },
  };
}

/** The chats marked as unread by hand, and how to change that. */
export function useUnreadMarks(userId: string) {
  const [shown, setShown] = useState<{ userId: string; marked: string[] }>({ userId: "", marked: [] });
  const marks = useRef<ReturnType<typeof startUnreadMarks> | null>(null);

  useEffect(() => {
    if (!userId) return;
    const started = startUnreadMarks(userId, (marked) => setShown({ userId, marked }));
    marks.current = started;
    return () => {
      marks.current = null;
      started.stop();
    };
  }, [userId]);

  return {
    markedChats: useMemo(() => (shown.userId === userId ? shown.marked : []), [shown, userId]),
    setUnreadMark: (chat: string, unread: boolean) => marks.current?.set(chat, unread),
  };
}
