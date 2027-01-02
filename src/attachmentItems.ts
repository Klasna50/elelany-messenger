import { openFileUrl, plainFileUrl } from "./chatFiles";
import type { MessageRow } from "./types";

export type AttachmentKind = "image" | "video" | "audio" | "pdf";
export type AttachmentItem = { key: string; kind: AttachmentKind; url: string; name: string; /** The picture of a video, if there is one. */ poster?: string; message: MessageRow };

const KIND_BY_EXTENSION: Record<string, AttachmentKind> = {
  pdf: "pdf",
  mp4: "video", m4v: "video", mov: "video", webm: "video",
  mp3: "audio", m4a: "audio", wav: "audio", ogg: "audio", aac: "audio",
};

export function attachmentKind(fileName: string): AttachmentKind | undefined {
  return KIND_BY_EXTENSION[fileName.split(".").pop()?.toLowerCase() || ""];
}

/** The address a file is known by, or "" if it does not lie in the app's own storage. A message can point anywhere. */
export function storedFileUrl(href: string): string {
  try {
    const url = new URL(plainFileUrl(href));
    if (url.protocol !== "https:" || !url.pathname.includes("/storage/v1/object/public/")) return "";
    url.searchParams.delete("download");
    return url.href;
  } catch {
    return "";
  }
}

function readLink(link: Element): Pick<AttachmentItem, "kind" | "url" | "name" | "poster"> | null {
  const picture = link.querySelector("img[data-attachment-image]")?.getAttribute("src");
  if (picture) {
    // While a photo's address is on its way only the link knows it.
    return { kind: "image", url: plainFileUrl((picture.startsWith("data:") && link.getAttribute("href")) || picture), name: link.closest("[data-file-name]")?.getAttribute("data-file-name") || "Photo" };
  }

  // A voice message is played in the chat.
  if (link.getAttribute("data-attachment") !== "file" || link.hasAttribute("data-voice-seconds")) return null;
  const name = link.getAttribute("download") || "";
  const kind = attachmentKind(name);
  const url = storedFileUrl(link.getAttribute("href") || "");
  if (!kind || !url) return null;
  return { kind, url, name, poster: (kind === "video" && link.querySelector("img")?.getAttribute("src")) || undefined };
}

/** The files a message carries that can be shown inside the app. `html` must already be cleaned. */
export function attachmentItems(message: MessageRow, html: string): AttachmentItem[] {
  const template = document.createElement("template");
  template.innerHTML = html;
  return Array.from(template.content.querySelectorAll("a")).flatMap((link) => {
    const found = readLink(link);
    return found ? [{ ...found, url: openFileUrl(found.url), poster: found.poster && openFileUrl(found.poster), key: `${message.id} ${found.url}`, message }] : [];
  });
}

/** Which file a click in the chat was on, or "" when the click should be left alone. */
export function attachmentKeyFromClick(target: EventTarget | null): string {
  const link = target instanceof Element ? target.closest("a") : null;
  const messageId = link?.closest("[data-message-id]")?.getAttribute("data-message-id");
  const found = link && messageId ? readLink(link) : null;
  return found ? `${messageId} ${found.url}` : "";
}
