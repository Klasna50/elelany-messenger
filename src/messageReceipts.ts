import { useEffect, useState } from "react";
import { supabase } from "./supabaseClient";
import type { MessageRow, Profile } from "./types";

// When a sent message reached each person and when they read it.

export type Receipt = { person: Profile; readAt: string | null; isDelivered: boolean; /** Null if it is not known when. */ deliveredAt: string | null };

type Row = { user_id: string; display_name: string | null; avatar_url: string | null; is_delivered: boolean; delivered_at: string | null; read_at: string | null };

async function load(message: MessageRow, members: Profile[]): Promise<Receipt[]> {
  const { data, error } = await supabase.rpc("get_message_info", { target_message_id: message.id });
  if (!error) {
    return ((data || []) as Row[]).map((row) => ({
      person: { id: row.user_id, display_name: row.display_name, avatar_url: row.avatar_url },
      readAt: row.read_at,
      isDelivered: row.is_delivered,
      deliveredAt: row.delivered_at,
    }));
  }

  // A server that does not keep the time of arrival yet still knows who has read it and who has it.
  const [reads, arrivals] = await Promise.all([
    supabase.from("message_reads").select("user_id, read_at").eq("message_id", message.id),
    supabase.from("chat_deliveries").select("user_id, delivered_at").eq("conversation_id", message.conversation_id),
  ]);
  if (reads.error) throw reads.error;
  const readAt = new Map((reads.data || []).map((row) => [row.user_id as string, row.read_at as string]));
  const upTo = new Map((arrivals.data || []).map((row) => [row.user_id as string, Date.parse(row.delivered_at as string)]));
  return members.map((person) => ({
    person,
    readAt: readAt.get(person.id) || null,
    isDelivered: readAt.has(person.id) || (upTo.get(person.id) || 0) >= Date.parse(message.created_at),
    deliveredAt: null,
  }));
}

/** Undefined while it is loading, null if it could not be loaded. `news` changes when somebody may have read it. */
export function useReceipts(message: MessageRow, members: Profile[], news: string) {
  const [receipts, setReceipts] = useState<Receipt[] | null>();

  useEffect(() => {
    let isCurrent = true;
    const refresh = () =>
      load(message, members).then(
        (loaded) => isCurrent && setReceipts(loaded),
        (error) => {
          console.warn("The message info could not be loaded", error);
          if (isCurrent) setReceipts((current) => current || null);
        }
      );
    void refresh();
    // Somebody in a group gets or reads it while the window is open.
    const timer = window.setInterval(refresh, 5000);
    return () => {
      isCurrent = false;
      window.clearInterval(timer);
    };
  }, [message.id, news]);

  return receipts;
}
