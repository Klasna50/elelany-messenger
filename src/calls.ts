import { useEffect, useState } from "react";
import { dateLocale, dateText, t } from "./language";
import { supabase } from "./supabaseClient";

// What the phone's Calls page shows. The app has always saved its calls; this
// only reads them.

const CALL_LIMIT = 60;

export type CallEntry = {
  id: string;
  conversationId: string;
  mode: "voice" | "video";
  outgoing: boolean;
  result: "answered" | "missed" | "declined";
  seconds: number | null;
  startedAt: string;
};

type SavedCall = {
  id: string;
  conversation_id: string;
  caller_id: string;
  mode: string;
  status: string;
  created_at: string;
  ended_at: string | null;
};

type SavedAnswer = {
  call_id: string;
  type: "call-accepted" | "call-declined";
  payload: { reason?: string } | null;
  created_at: string;
};

/** The latest calls in this account's chats, newest first. Null when they could not be loaded. */
async function loadCalls(userId: string): Promise<CallEntry[] | null> {
  const { data, error } = await supabase
    .from("calls")
    .select("id, conversation_id, caller_id, mode, status, created_at, ended_at")
    .order("created_at", { ascending: false })
    .limit(CALL_LIMIT);

  if (error) {
    console.warn("Calls could not be loaded", error);
    return null;
  }

  const calls = (data || []) as unknown as SavedCall[];
  if (!calls.length) return [];

  // A call itself only remembers that it ended. Whether anybody picked up is in its signals.
  const { data: signals, error: signalsError } = await supabase
    .from("call_signals")
    .select("call_id, type, payload, created_at")
    .in("type", ["call-accepted", "call-declined"])
    .in("call_id", calls.map((call) => call.id));

  if (signalsError) {
    console.warn("Answers to calls could not be loaded", signalsError);
    return null;
  }

  const answers = (signals || []) as unknown as SavedAnswer[];

  return calls
    .filter((call) => call.status !== "ringing" || Date.now() - Date.parse(call.created_at) > 60_000)
    .map((call) => {
      const own = answers.filter((answer) => answer.call_id === call.id);
      const accepted = own.find((answer) => answer.type === "call-accepted");
      // During another call the app declines by itself. That call was missed.
      const declined = own.some((answer) => answer.type === "call-declined" && answer.payload?.reason !== "busy");
      return {
        id: call.id,
        conversationId: call.conversation_id,
        mode: call.mode === "video" ? "video" : "voice",
        outgoing: call.caller_id === userId,
        result: accepted ? "answered" : declined ? "declined" : "missed",
        seconds: accepted && call.ended_at ? Math.max(0, Math.round((Date.parse(call.ended_at) - Date.parse(accepted.created_at)) / 1000)) : null,
        startedAt: call.created_at,
      };
    });
}

export const isMissedCall = (call: CallEntry) => !call.outgoing && call.result === "missed";

/** `calls` is null until they are loaded. A missed call is new until the Calls page is opened. */
export function useCalls(userId: string, { inCall, pageOpen }: { inCall: boolean; pageOpen: boolean }) {
  const [calls, setCalls] = useState<CallEntry[] | null>(null);
  const [callsFailed, setCallsFailed] = useState(false);
  const [seenUpTo, setSeenUpTo] = useState("");

  useEffect(() => {
    setCalls(null);
    setSeenUpTo("");
  }, [userId]);

  useEffect(() => {
    if (!userId || inCall) return;
    let current = true;
    const load = async () => {
      if (document.visibilityState === "hidden") return;
      const loaded = await loadCalls(userId);
      if (!current) return;
      setCallsFailed(!loaded);
      if (loaded) setCalls(loaded);
    };
    // Whoever hangs up saves the end of the call a moment later.
    const timer = window.setTimeout(load, 1500);
    document.addEventListener("visibilitychange", load);
    return () => {
      current = false;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", load);
    };
  }, [userId, inCall, pageOpen]);

  useEffect(() => {
    if (!calls) return;
    const key = `elelany-calls-seen-${userId}`;
    const saved = window.localStorage.getItem(key);
    // Calls from before this page was first used are not new.
    const next = pageOpen || saved === null ? calls[0]?.startedAt ?? "0" : saved;
    window.localStorage.setItem(key, next);
    setSeenUpTo(next);
  }, [calls, pageOpen]);

  const isNewMissedCall = (call: CallEntry) => isMissedCall(call) && Boolean(seenUpTo) && call.startedAt > seenUpTo;

  return { calls, callsFailed, isNewMissedCall };
}

function durationText(seconds: number): string {
  if (seconds < 60) return t("{count} sec", { count: seconds });
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return t("{count} min", { count: minutes });
  return minutes % 60 ? t("{hours} h {minutes} min", { hours: Math.floor(minutes / 60), minutes: minutes % 60 }) : t("{hours} h", { hours: minutes / 60 });
}

export function callText(call: CallEntry): string {
  if (call.result === "declined") return t("Declined");
  if (call.result === "missed") return call.outgoing ? t("No answer") : t("Missed");
  const direction = call.outgoing ? t("Outgoing") : t("Incoming");
  return call.seconds === null ? direction : `${direction}, ${durationText(call.seconds)}`;
}

/** 14:05 today, then "Yesterday", the weekday for a week, and the date after that. */
export function callTimeText(startedAt: string, now = new Date()): string {
  const date = new Date(startedAt);
  const midnight = (value: Date) => new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime();
  const daysAgo = Math.round((midnight(now) - midnight(date)) / 86_400_000);
  const two = (value: number) => String(value).padStart(2, "0");
  if (daysAgo <= 0) return `${two(date.getHours())}:${two(date.getMinutes())}`;
  if (daysAgo === 1) return t("Yesterday");
  if (daysAgo < 7) return date.toLocaleDateString(dateLocale(), { weekday: "long" });
  return dateText(date);
}
