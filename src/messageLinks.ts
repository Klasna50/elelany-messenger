import { showVideoPreview } from "./videoPreview";

// Makes stored messages more useful when they are shown: web addresses become
// links, and file cards get their real name. Nothing here is saved back.
// The result is NOT safe to show by itself: safeMessageHtml() must come after.

const URL_IN_TEXT = /\b(?:https?:\/\/|www\.)[^\s<>"']+/gi;

/** Removes characters that can make "exe.pdf" out of a file ending in .exe. */
export function displayFileName(name: string): string {
  return name.replace(/[\u0000-\u001f\u007f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "").trim() || "File";
}

/** Storage only keeps a file's name on download when the address asks for it. */
export function withDownloadName(fileUrl: string, fileName: string): string {
  try {
    const url = new URL(fileUrl);
    if (!/\/storage\/v1\/object\/(public|sign)\//.test(url.pathname)) return fileUrl;
    url.searchParams.set("download", displayFileName(fileName));
    return url.href;
  } catch {
    return fileUrl;
  }
}

// "See https://a.com/x." should not include the full stop, but
// "https://en.wikipedia.org/wiki/Bird_(film)" should keep its bracket.
function trimUrl(value: string): string {
  let url = value;
  for (;;) {
    const last = url.slice(-1);
    const open = { ")": "(", "]": "[", "}": "{" }[last];
    const unmatched = open ? url.split(last).length > url.split(open).length : /[.,;:!?…*_~]/.test(last);
    if (!unmatched) return url;
    url = url.slice(0, -1);
  }
}

function toHref(value: string): string {
  try {
    const url = new URL(/^www\./i.test(value) ? `https://${value}` : value);
    return url.hostname.includes(".") ? url.href : "";
  } catch {
    return "";
  }
}

function linkTextNode(node: Text): void {
  const text = node.data;
  const parts: Node[] = [];
  let done = 0;
  for (const match of text.matchAll(URL_IN_TEXT)) {
    const address = trimUrl(match[0]);
    const href = toHref(address);
    if (!href) continue;
    const link = document.createElement("a");
    link.setAttribute("href", href);
    link.textContent = address;
    parts.push(document.createTextNode(text.slice(done, match.index)), link);
    done = match.index + address.length;
  }
  if (!parts.length) return;
  node.replaceWith(...parts, document.createTextNode(text.slice(done)));
}

export function enhanceMessageHtml(html: string): string {
  if (!/https?:\/\/|www\.|data-attachment=/i.test(html)) return html;

  // A template is inert: nothing in it loads or runs while it is edited.
  const template = document.createElement("template");
  template.innerHTML = html;

  // Messages sent before file names were shown only carry it in "download".
  for (const card of template.content.querySelectorAll('a[data-attachment="file"][download]')) {
    const name = displayFileName(card.getAttribute("download") || "");
    card.setAttribute("href", withDownloadName(card.getAttribute("href") || "", name));
    card.setAttribute("download", name);
    const label = card.querySelector(":scope > span:last-child > span:first-child");
    if (label) label.textContent = name;
    showVideoPreview(card, name);
  }

  const walker = document.createTreeWalker(template.content, NodeFilter.SHOW_TEXT);
  const texts: Text[] = [];
  while (walker.nextNode()) texts.push(walker.currentNode as Text);
  for (const text of texts) if (!text.parentElement?.closest("a")) linkTextNode(text);

  return template.innerHTML;
}

/** The first web link the sender wrote, ignoring quoted text and file cards. */
export function firstLink(html: string): string {
  if (!/<a\b/i.test(html)) return "";
  const template = document.createElement("template");
  template.innerHTML = html;
  for (const link of template.content.querySelectorAll("a[href]")) {
    const href = link.getAttribute("href") || "";
    if (/^https?:/i.test(href) && !link.closest("[data-message-context], [data-attachment]")) return href;
  }
  return "";
}

export function attachedFileName(html: string): string {
  if (!/data-attachment="file"/.test(html)) return "";
  const template = document.createElement("template");
  template.innerHTML = html;
  const name = template.content.querySelector('a[data-attachment="file"]')?.getAttribute("download");
  return name ? displayFileName(name) : "";
}
