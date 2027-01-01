import { useEffect, useState } from "react";
import { supabase } from "./supabaseClient";

// How far messages have come: per chat and person the moment up to which everything has reached
// one of their devices. The sender's ticks compare a message's time with it.

/** One tick, two ticks, two green ticks. */
export type MessageStatus = "sent" | "delivered" | "read";

type Row = { conversation_id: string; user_id: string; delivered_at: string };
/** Null where the server does not keep this. */
type Times = Record<string, number> | null;

/**
 * Tells the server that the newest messages have arrived here, and the open chat how far its own ones have come.
 * `newestReceived` is the time of the newest message from somebody else in any chat.
 */
export function useDeliveries(userId: string, chatId: string, newestReceived: string) {
  // Kept for each chat, so that the ticks are right at once when it is opened again.
  const [byChat, setByChat] = useState<Record<string, Times>>({});

  useEffect(() => setByChat({}), [userId]);

  useEffect(() => {
    if (!userId || !newestReceived) return;
    void supabase.rpc("mark_chats_delivered").then(({ error }) => {
      if (error) console.warn("mark_chats_delivered failed", error);
    });
  }, [userId, newestReceived]);

  useEffect(() => {
    if (!userId || !chatId) return;
    let isCurrent = true;

    const load = async () => {
      const { data, error } = await supabase.from("chat_deliveries").select("user_id, delivered_at").eq("conversation_id", chatId);
      if (!isCurrent) return;
      if (error) console.warn("Deliveries could not be loaded", error);
      const times = error ? null : Object.fromEntries(((data || []) as Row[]).map((row) => [row.user_id, Date.parse(row.delivered_at)]));
      setByChat((current) => ({ ...current, [chatId]: times }));
    };

    const channel = supabase
      .channel(`deliveries-${chatId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "chat_deliveries", filter: `conversation_id=eq.${chatId}` }, ({ new: row }) => {
        const { user_id, delivered_at } = row as Partial<Row>;
        if (user_id && delivered_at) setByChat((current) => ({ ...current, [chatId]: { ...current[chatId], [user_id]: Date.parse(delivered_at) } }));
      })
      // Also after a lost connection, for what was missed meanwhile.
      .subscribe((status) => {
        if (status === "SUBSCRIBED") void load();
      });
    void load();

    return () => {
      isCurrent = false;
      void supabase.removeChannel(channel);
    };
  }, [userId, chatId]);

  /** Whether a message of the open chat has reached all of these people. As long as nobody knows, it counts as delivered. */
  return (createdAt: string, people: string[]) => {
    const times = byChat[chatId];
    return !times || people.every((id) => times[id] >= Date.parse(createdAt));
  };
}
