// Turns what the database tells about a message, a reaction or a call into what
// Apple and Google want to be sent. The phones' side of it is in
// ios/App/App/PhoneNotifications.swift and
// android/app/src/main/java/com/elelany/messenger/NotificationService.java.

const DAY = 24 * 60 * 60;
const RING_SECONDS = 30;
const VIDEO_FILE = /\.(mp4|m4v|mov|webm|avi|mkv|3gp)$/i;
const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', nbsp: " " };

function decode(text) {
  return text.replace(/&(?:(amp|lt|gt|quot|nbsp)|#(\d{1,7})|#x([\da-f]{1,6}));/gi, (entity, name, decimal, hex) => {
    if (name) return ENTITIES[name.toLowerCase()];
    const code = decimal ? Number(decimal) : parseInt(hex, 16);
    return code <= 0x10ffff ? String.fromCodePoint(code) : entity;
  });
}

function htmlToText(html) {
  const text = html
    .replace(/<img\b[^>]*data-twemoji[^>]*>/gi, (image) => image.match(/\balt="([^"]*)"/i)?.[1] || "")
    .replace(/<(?:br|\/?div|\/?p|\/?li|\/?ul|\/?ol|\/?blockquote)\b[^>]*>/gi, "\n")
    .replace(/<[^>]*>?/g, ""); // the last one may have been cut off
  return tidy(decode(text));
}

// Without invisible characters that turn text around or stretch it.
function tidy(text) {
  return text
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f\u200b\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/ ?\n\s*/g, "\n")
    .trim();
}

function shorten(text, length) {
  const letters = [...text];
  return letters.length > length ? `${letters.slice(0, length).join("").trim()}…` : text;
}

/** What the message says, in a few words. Compare getMessagePreviewText() in src/App.tsx. */
function previewOf({ text = "", html = "" }) {
  // An answer carries the message it belongs to in front, a forwarded one a small sign.
  const own = html
    .replace(/<div data-message-context=[\s\S]*?<\/div><\/div><\/div>/i, "")
    .replace(/<div data-forwarded-message=[\s\S]*?<\/div>/i, "");

  const file = own.match(/<a\b[^>]*data-attachment="file"[^>]*>/i)?.[0];
  if (file) {
    const name = tidy(decode(file.match(/\bdownload="([^"]*)"/i)?.[1] || "")) || "File";
    return VIDEO_FILE.test(name) ? { sign: "🎥", words: "Video" } : { sign: "📎", words: shorten(name, 120) };
  }

  const photo = /data-attachment="image"|data-screenshot-composer/i.test(own);
  const words = shorten(htmlToText(own), 300);
  if (photo) return { sign: "📷", words: words || "Photo" };
  if (words) return { words, isText: true };
  if (/data-animated-emoji=/i.test(own)) return { words: "Animated emoji" };
  if (/data-sticker=/i.test(own)) return { words: "Sticker" };
  return { words: shorten(tidy(text), 300) || "Message", isText: true };
}

/** The lines of a notification. */
export function wordsFor(news) {
  const from = shorten(tidy(news.from?.name || ""), 80) || "Someone";
  const group = news.group && shorten(tidy(news.group), 80);
  const callName = news.video ? "video call" : "voice call";

  switch (news.kind) {
    case "message": {
      const { sign, words } = previewOf(news);
      return { from, group, body: [sign, words].filter(Boolean).join(" ") };
    }
    case "reaction": {
      const { sign, words, isText } = previewOf(news);
      const message = isText ? `“${shorten(words, 100)}”` : [sign, words].filter(Boolean).join(" ");
      return { from, group, body: `Reacted ${news.emoji} to ${message}` };
    }
    case "incoming-call":
      return { from, group, body: `Incoming ${callName}` };
    case "missed-call":
      return { from, group, body: `Missed ${callName}` };
    case "call-accepted":
      return { from, group, body: "Answered on another device" };
    case "call-declined":
      return { from, group, body: "Declined on another device" };
    default:
      return null; // "read" has nothing to say
  }
}

// What a later notification of the same kind replaces: "calling" becomes "missed call".
function nameOf(news) {
  if (news.call) return `call-${news.call}`;
  if (news.kind === "reaction") return `${news.message}-${news.from?.id || ""}`.replace(/-/g, "").slice(0, 64);
  return news.message || news.chat;
}

const now = () => Math.floor(Date.now() / 1000);

export function forApple(news, { token, unread }) {
  const about = { kind: news.kind, chat: news.chat, message: news.message, call: news.call };
  const words = wordsFor(news);

  // Only corrects the number on the icon. The app, if it is awake, takes the
  // notifications of that chat away.
  if (!words) {
    return {
      token,
      headers: { "apns-priority": 5, "apns-expiration": now() + DAY },
      payload: { aps: { badge: unread, "content-available": 1 }, ...about },
    };
  }

  const rings = news.kind === "incoming-call";
  const quiet = news.kind === "call-accepted" || news.kind === "call-declined";
  return {
    token,
    headers: {
      "apns-priority": quiet ? 5 : 10,
      "apns-expiration": now() + (rings ? RING_SECONDS : 7 * DAY),
      "apns-collapse-id": nameOf(news),
    },
    payload: {
      aps: {
        // Android has a picture of a phone there.
        alert: { title: words.from, subtitle: words.group, body: rings ? `${news.video ? "📹" : "📞"} ${words.body}` : words.body },
        badge: unread,
        sound: rings ? "ring.wav" : news.kind === "message" || news.kind === "reaction" ? "default" : undefined,
        category: rings ? "call" : undefined,
        "thread-id": news.chat,
        "interruption-level": quiet ? "passive" : undefined,
        // Wakes the app for a moment: it tells the sender that the message has arrived.
        "content-available": quiet || news.kind === "message" ? 1 : undefined,
      },
      ...about,
    },
  };
}

// There is room for 4 KB, and a picture's address could be the whole picture.
const pictureOf = (address) => (/^https:\S{1,1000}$/.test(address || "") ? address : undefined);

// Android draws the notification itself, in NotificationService.java. Everything
// has to be text, and Google keeps some names for itself, "from" for example.
export function forGoogle(news, { token }) {
  const words = wordsFor(news);
  const data = {
    kind: news.kind,
    name: nameOf(news),
    chat: news.chat,
    message: news.message,
    call: news.call,
    video: news.video && "true",
    at: news.at && String(news.at),
    sender: words?.from,
    senderId: news.from?.id,
    picture: pictureOf(news.from?.picture),
    group: words?.group,
    groupPicture: pictureOf(news.groupPicture),
    body: words?.body,
  };
  return {
    token,
    data: Object.fromEntries(Object.entries(data).filter(([, value]) => value)),
    android: {
      priority: news.kind === "read" ? "NORMAL" : "HIGH",
      ttl: `${news.kind === "incoming-call" ? RING_SECONDS : 7 * DAY}s`,
    },
  };
}
