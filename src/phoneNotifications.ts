import { Capacitor, registerPlugin, type PluginListenerHandle } from "@capacitor/core";
import { useEffect, useRef, useState } from "react";
import type { TextKey } from "./language";
import { isPhoneApp } from "./platform";
import { supabase } from "./supabaseClient";

// Notifications of the phone apps. The phone shows them and passes on the taps:
// ios/App/App/PhoneNotifications.swift and PhoneNotifications.java for Android.
// Who gets one is decided in supabase/push-notifications.sql.

/** What a notification is about. Ids that do not apply are empty. */
export type PhoneNews = {
  kind: "message" | "reaction" | "incoming-call" | "missed-call" | "call-accepted" | "call-declined" | "read";
  chat: string;
  message: string;
  call: string;
  /** Tapped on "Accept". */
  accept?: boolean;
};

type PhoneNotificationsPlugin = {
  /** Asks for permission the first time. `phone` is this phone's address at Apple or Google, `xiaomi` who made it. */
  start(options: { server: string; serverKey: string }): Promise<{ allowed: boolean; phone?: string; xiaomi?: boolean }>;
  stop(): Promise<void>;
  setScreen(screen: PhoneScreen): Promise<void>;
  setUnread(unread: { count: number; chats: string[]; asOf: number }): Promise<void>;
  /** The phone's page about this app's notifications. On Android `app` opens the one about everything else. */
  openSettings(options?: { app: boolean }): Promise<void>;
  addListener(event: "tapped" | "arrived", listener: (news: PhoneNews) => void): Promise<PluginListenerHandle>;
};

type PhoneScreen = { chat: string; chatList: boolean; calls: boolean };

/** "unreachable": allowed, but the server does not know this phone, or Apple or Google give it no address. */
type PhoneNotificationsState = "on" | "off" | "unreachable";

/** For the settings. */
export const notificationsText: Record<PhoneNotificationsState, TextKey> = {
  on: "On for messages, reactions and calls.",
  off: "Off. You can allow them in the phone's settings.",
  unreachable:
    Capacitor.getPlatform() === "ios"
      ? "They cannot reach this phone right now."
      : "They cannot reach this phone. They need Google's services and a connection.",
};

const plugin = registerPlugin<PhoneNotificationsPlugin>("PhoneNotifications");

const HOUR_MS = 3_600_000;

// This phone's address: while the server knows it, and once it should forget it.
const PHONE_KEY = "elelany-phone";
const FORGET_KEY = "elelany-forget-phone";

// What the server was told last.
let savedDetails = "";

// One after the other, so that signing in cannot be overtaken by signing out.
let lastRequest: Promise<unknown> = Promise.resolve();
const inOrder = (request: () => Promise<unknown>) => {
  lastRequest = lastRequest.then(request).catch((error) => console.warn("Notifications", error));
  return lastRequest;
};

async function savePhone(phone: string, quietChats: string[], blockedPeople: string[]) {
  const { error } = await supabase.rpc("save_push_device", {
    device_token: phone,
    device_kind: Capacitor.getPlatform() === "ios" ? "apns" : "fcm",
    quiet_chats: quietChats,
    blocked_people: blockedPeople,
  });
  if (error) throw error;
  window.localStorage.setItem(PHONE_KEY, phone);
  if (window.localStorage.getItem(FORGET_KEY) === phone) window.localStorage.removeItem(FORGET_KEY);
}

async function forgetPhone() {
  const phone = window.localStorage.getItem(FORGET_KEY);
  if (!phone) return;
  const { error } = await supabase.rpc("forget_push_device", { device_token: phone });
  if (error) throw error; // without a connection: at the next start
  window.localStorage.removeItem(FORGET_KEY);
}

/** For signing out: nothing about this account may appear on the phone any more. */
export function stopPhoneNotifications() {
  if (!isPhoneApp) return;
  const phone = window.localStorage.getItem(PHONE_KEY);
  if (phone) window.localStorage.setItem(FORGET_KEY, phone);
  window.localStorage.removeItem(PHONE_KEY);
  savedDetails = "";
  void plugin.stop();
  void inOrder(forgetPhone);
}

export const openNotificationSettings = () => void plugin.openSettings();
export const openAppSettings = () => void plugin.openSettings({ app: true });

/**
 * Signs this phone up for notifications and keeps them in step with the app.
 * Answers whether they reach the phone, null while that is not known, and
 * whether it is one of Xiaomi's, which hide most of them at first. Does nothing
 * on the website and on computers.
 */
export function usePhoneNotifications({
  userId,
  quietChats,
  blockedPeople,
  screen,
  unread,
  onTapped,
  onArrived,
}: {
  userId: string;
  quietChats: string[];
  blockedPeople: string[];
  screen: PhoneScreen;
  /** `asOf` is when the chat list was asked for that says so, 0 before the first time. */
  unread: { count: number; chats: string[]; asOf: number };
  onTapped: (news: PhoneNews) => void;
  /** While the app is open. */
  onArrived: (news: PhoneNews) => void;
}) {
  const [state, setState] = useState<PhoneNotificationsState | null>(null);
  const [onXiaomi, setOnXiaomi] = useState(false);
  const [visits, setVisits] = useState(0);
  const misses = useRef(0);
  const inFrontSince = useRef(0);
  const handlers = useRef({ onTapped, onArrived });
  handlers.current = { onTapped, onArrived };

  useEffect(() => {
    if (!isPhoneApp) return;
    void inOrder(forgetPhone);

    const listeners = [
      plugin.addListener("tapped", (news) => handlers.current.onTapped(news)),
      plugin.addListener("arrived", (news) => handlers.current.onArrived(news)),
    ];
    const noticeVisit = () => {
      if (document.visibilityState === "hidden") return;
      inFrontSince.current = Date.now();
      setVisits((count) => count + 1);
    };
    document.addEventListener("visibilitychange", noticeVisit);
    return () => {
      document.removeEventListener("visibilitychange", noticeVisit);
      listeners.forEach((listener) => void listener.then((handle) => handle.remove()));
    };
  }, []);

  // Once the first chats are there, the question whether to allow notifications makes sense.
  // Asked again on every visit, because it can be changed in the phone's settings.
  const ready = Boolean(userId) && unread.asOf > 0;
  const lists = JSON.stringify([quietChats, blockedPeople]);
  useEffect(() => {
    if (!isPhoneApp || !ready) return;
    let current = true;
    let nextTry = 0;
    // No connection, or a brand-new Android phone, which may need some minutes for its first address.
    const tryLater = () => {
      if (!current) return;
      setState("unreachable");
      misses.current += 1;
      nextTry = window.setTimeout(() => setVisits((count) => count + 1), Math.min(15_000 * 2 ** (misses.current - 1), HOUR_MS));
    };
    const works = () => {
      if (!current) return;
      setState("on");
      misses.current = 0;
    };
    plugin
      .start({ server: import.meta.env.VITE_SUPABASE_URL, serverKey: import.meta.env.VITE_SUPABASE_ANON_KEY })
      .then(({ allowed, phone, xiaomi = false }) => {
        if (!current) return;
        setOnXiaomi(xiaomi);
        if (!allowed) return setState("off");
        if (!phone) return tryLater();
        const details = `${userId} ${phone} ${lists}`;
        if (details === savedDetails) return works();
        void inOrder(async () => {
          if (!current) return;
          try {
            await savePhone(phone, quietChats, blockedPeople);
          } catch (error) {
            tryLater();
            throw error;
          }
          savedDetails = details;
          works();
        });
      })
      .catch((error) => console.warn("Notifications", error));
    return () => {
      current = false;
      window.clearTimeout(nextTry);
    };
  }, [userId, ready, lists, visits]);

  useEffect(() => {
    if (isPhoneApp && userId) void plugin.setScreen(screen);
  }, [userId, screen.chat, screen.chatList, screen.calls]);

  const unreadChats = unread.chats.join();
  useEffect(() => {
    // After a while in the background, only a list loaded since then can say what is unread.
    if (!isPhoneApp || !ready || unread.asOf < inFrontSince.current) return;
    void plugin.setUnread(unread);
  }, [ready, unread.asOf, unread.count, unreadChats]);

  return { state, onXiaomi };
}
