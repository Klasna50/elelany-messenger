import { useEffect, useRef } from "react";
import { t } from "./language";
import type { PhoneNews } from "./phoneNotifications";

// Notifications of the Mac app, shown by electron/main.cjs. The app keeps running
// when its window is closed, so it notices by itself what is new. The phones are
// told by the server instead, see phoneNotifications.ts.

type MacNotification = {
  /** A later one with the same id takes the place of the one before. */
  id: string;
  title: string;
  subtitle?: string;
  body: string;
  silent?: boolean;
  /** What a click opens. */
  news: PhoneNews;
};

type MacApp = {
  platform?: string;
  notify?: (notification: MacNotification) => void;
  /** Takes away one notification, or all of a chat. Without anything: all of them. */
  clearNotifications?: (which?: { id?: string; chat?: string }) => void;
  onNotificationTapped?: (listener: (news: PhoneNews) => void) => () => void;
  openNotificationSettings?: () => void;
};

const app = (window as unknown as { elelany?: MacApp }).elelany;
const mac = app?.platform === "darwin" && app.notify ? app : undefined;

export const hasMacNotifications = Boolean(mac);
export const openMacNotificationSettings = () => mac?.openNotificationSettings?.();

export type MacNewsChat = {
  id: string;
  name: string;
  isGroup: boolean;
  /** Muted or hidden. A call rings there all the same. */
  quiet: boolean;
  unread: number;
  newest: { id: string; from: string; fromName: string; at: string; preview: string } | null;
};

export type MacNewsReaction = {
  id: string;
  chat: string;
  message: string;
  from: string;
  fromName: string;
  emoji: string;
  at: string;
  preview: string;
};

type MacCall = { id: string; chat: string; from: string; video: boolean };

const callText = (state: string, video: boolean) => `${state} · ${video ? t("Video call") : t("Voice call")}`;

/**
 * Tells about new messages, reactions and calls while another app is in front.
 * Does nothing on phones, on the website and on Windows.
 */
export function useMacNotifications({
  userId,
  chats,
  reactions,
  ringing,
  blockedPeople,
  isInFront,
  onTapped,
}: {
  userId: string;
  chats: MacNewsChat[];
  /** Those to this person's own messages. */
  reactions: MacNewsReaction[];
  ringing: MacCall | null;
  blockedPeople: string[];
  isInFront: () => boolean;
  onTapped: (news: PhoneNews) => void;
}) {
  const tapped = useRef(onTapped);
  tapped.current = onTapped;
  // Whatever is older than this was there before, and is no news.
  const since = useRef(0);
  const newestTold = useRef(new Map<string, number>());
  const reactionsTold = useRef(new Set<string>());

  useEffect(() => mac?.onNotificationTapped?.((news) => tapped.current(news)), []);

  useEffect(() => {
    if (!mac || !userId) return;
    since.current = Date.now();
    newestTold.current = new Map();
    reactionsTold.current = new Set();
    return () => mac.clearNotifications?.(); // signed out
  }, [userId]);

  // Goes by the list of chats rather than by single messages. So it also tells about
  // what came while the Mac was asleep, and only once if several come together.
  const firstList = useRef("");
  useEffect(() => {
    if (!mac || !userId || !chats.length) return;
    const isFirst = firstList.current !== userId;
    firstList.current = userId;

    for (const chat of chats) {
      if (!chat.unread) mac.clearNotifications?.({ chat: chat.id }); // read, maybe on the phone
      const { newest } = chat;
      if (!newest) continue;
      const at = new Date(newest.at).getTime();
      const told = newestTold.current.get(chat.id) ?? (isFirst ? at : since.current);
      // Not when the last message was deleted and an older one is the newest again.
      newestTold.current.set(chat.id, Math.max(at, told));
      if (at <= told || !chat.unread || chat.quiet || newest.from === userId || isInFront()) continue;
      if (!chat.isGroup && blockedPeople.includes(newest.from)) continue;
      mac.notify!({
        id: `message-${newest.id}`,
        title: newest.fromName,
        subtitle: chat.isGroup ? chat.name : undefined,
        body: newest.preview,
        news: { kind: "message", chat: chat.id, message: newest.id, call: "" },
      });
    }
  }, [userId, chats]);

  useEffect(() => {
    if (!mac || !userId) return;
    for (const reaction of reactions) {
      if (new Date(reaction.at).getTime() <= since.current || reactionsTold.current.has(reaction.id)) continue;
      reactionsTold.current.add(reaction.id);
      const chat = chats.find((item) => item.id === reaction.chat);
      if (!chat || chat.quiet || isInFront()) continue;
      if (!chat.isGroup && blockedPeople.includes(reaction.from)) continue;
      mac.notify!({
        id: `reaction-${reaction.message}-${reaction.from}`,
        title: reaction.fromName,
        subtitle: chat.isGroup ? chat.name : undefined,
        body: t("Reacted {emoji} to: {message}", { emoji: reaction.emoji, message: reaction.preview }),
        news: { kind: "reaction", chat: chat.id, message: reaction.message, call: "" },
      });
    }
  }, [userId, reactions]);

  // The app itself rings, so this one makes no sound.
  const ringingId = ringing?.id;
  useEffect(() => {
    if (!mac || !ringing) return;
    if (!isInFront()) {
      mac.notify!({
        id: `call-${ringing.id}`,
        title: ringing.from,
        body: callText(t("Incoming call"), ringing.video),
        silent: true,
        news: { kind: "incoming-call", chat: ringing.chat, message: "", call: ringing.id },
      });
    }
    return () => mac.clearNotifications?.({ id: `call-${ringing.id}` });
  }, [ringingId]);
}

/** The caller gave up before anybody answered. */
export function tellMissedCall(call: MacCall) {
  mac?.notify!({
    id: `missed-${call.id}`,
    title: call.from,
    body: callText(t("Missed"), call.video),
    news: { kind: "missed-call", chat: call.chat, message: "", call: "" },
  });
}
