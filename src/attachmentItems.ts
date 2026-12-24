import type { MessageRow } from "./types";

export type AttachmentKind = "image" | "video" | "audio" | "pdf";
export type AttachmentItem = { key: string; kind: AttachmentKind; url: string; name: string; message: MessageRow };

const KIND_BY_EXTENSION: Record<string, AttachmentKind> = {
  pdf: "pdf",
  mp4: "video", m4v: "video", mov: "video", webm: "video",
  mp3: "audio", m4a: "audio", wav: "audio", ogg: "audio", aac: "audio",
};

function readLink(link: Element): Pick<AttachmentItem, "kind" | "url" | "name"> | null {
  const picture = link.querySelector("img[data-attachment-image]")?.getAttribute("src");
  if (picture) {
    return { kind: "image", url: picture, name: link.closest("[data-file-name]")?.getAttribute("data-file-name") || "Photo" };
  }

  if (link.getAttribute("data-attachment") !== "file") return null;
  const name = link.getAttribute("download") || "";
  const kind = KIND_BY_EXTENSION[name.split(".").pop()?.toLowerCase() || ""];
  if (!kind) return null;

  // A message can point anywhere, so only files from the chat's own storage are opened.
  let url: URL;
  try {
    url = new URL(link.getAttribute("href") || "");
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || !url.pathname.includes("/storage/v1/object/public/")) return null;
  url.searchParams.delete("download");
  return { kind, url: url.href, name };
}

/** The files a message carries that can be shown inside the app. `html` must already be cleaned. */
export function attachmentItems(message: MessageRow, html: string): AttachmentItem[] {
  const template = document.createElement("template");
  template.innerHTML = html;
  return Array.from(template.content.querySelectorAll("a")).flatMap((link) => {
    const found = readLink(link);
    return found ? [{ ...found, key: `${message.id} ${found.url}`, message }] : [];
  });
}

/** Which file a click in the chat was on, or "" when the click should be left alone. */
export function attachmentKeyFromClick(target: EventTarget | null): string {
  const link = target instanceof Element ? target.closest("a") : null;
  const messageId = link?.closest("[data-message-id]")?.getAttribute("data-message-id");
  const found = link && messageId ? readLink(link) : null;
  return found ? `${messageId} ${found.url}` : "";
}
