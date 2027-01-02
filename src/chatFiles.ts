import { useEffect, useReducer } from "react";
import { supabase } from "./supabaseClient";

// Photos and files of the chats. A message keeps the plain address of a file, which never changes. To show or open
// the file, the app asks the server for an address that works for a day; the server gives it to people of the chat.
// Only plain addresses may be saved: what comes out of the page goes through withPlainFiles() first.

export const CHAT_UPLOAD_BUCKET = "chat-uploads";

const VALID_SECONDS = 24 * 60 * 60;
/** An address is not handed out any more when it is about to end. */
const SPARE_MS = 2 * 60 * 60 * 1000;
const RENEW_EVERY_MS = 30 * 60 * 1000;
/** After a "no", or without a connection, the same file is not asked for again at once. */
const PAUSE_MS = 60 * 1000;
const PER_REQUEST = 200;
const STORAGE_KEY = "elelany-chat-files";
const KEPT = 400;
const NOTHING_YET = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";

const OPENED = "/object/sign/";
const PLAIN = "/object/public/";
const plainStart = supabase.storage.from(CHAT_UPLOAD_BUCKET).getPublicUrl("").data.publicUrl.replace(/\/?$/, "/");
const openedStart = plainStart.replace(PLAIN, OPENED);

type Opened = { url: string; until: number };

// Kept between two starts, so that a photo keeps its address and the browser does not load it again.
const opened = new Map<string, Opened>(
  (() => {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]") as Array<[string, Opened]>;
    } catch {
      return [];
    }
  })(),
);
const refused = new Map<string, number>();

function keep() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([...opened].filter(([, entry]) => entry.until - SPARE_MS > Date.now()).slice(-KEPT)));
  } catch {
    // Without storage they last until the app is closed.
  }
}

supabase.auth.onAuthStateChange((event) => {
  if (event !== "SIGNED_OUT") return;
  opened.clear();
  refused.clear();
  keep();
});

/** Where a file lies, or "" if the address is not one of a chat's file here. */
function pathOf(address: string): string {
  const start = [plainStart, openedStart].find((known) => address.startsWith(known));
  if (!start) return "";
  try {
    return decodeURIComponent(address.slice(start.length).split(/[?#]/)[0]);
  } catch {
    return "";
  }
}

function usable(path: string): string {
  const entry = opened.get(path);
  return entry && entry.until - SPARE_MS > Date.now() ? entry.url : "";
}

const onPause = (path: string) => (refused.get(path) || 0) > Date.now();

/** The address that is saved in messages and stays the same. */
export function plainFileUrl(address: string): string {
  if (!address.startsWith(openedStart)) return address;
  const url = new URL(address.replace(openedStart, plainStart));
  url.searchParams.delete("token");
  return url.href;
}

/** The address that opens the file now, if there is one yet. */
export function openFileUrl(address: string): string {
  const url = usable(pathOf(address));
  if (!url) return address;
  const download = new URL(address).searchParams.get("download");
  if (download === null) return url;
  const withName = new URL(url);
  withName.searchParams.set("download", download);
  return withName.href;
}

async function ask(paths: string[]) {
  const { data, error } = await supabase.storage.from(CHAT_UPLOAD_BUCKET).createSignedUrls(paths, VALID_SECONDS);
  if (error) console.warn("Files could not be opened", error);
  const until = Date.now() + VALID_SECONDS * 1000;
  for (const entry of data || []) {
    if (!entry.path || !entry.signedUrl || entry.error) continue;
    opened.delete(entry.path); // the newest stand last
    opened.set(entry.path, { url: entry.signedUrl, until });
  }
  for (const path of paths) if (!usable(path)) refused.set(path, Date.now() + PAUSE_MS);
  keep();
}

// What is asked for at the same moment goes out as one request.
const coming = new Map<string, Promise<void>>();
let waiting: { paths: string[]; done: Promise<void> } | null = null;

function openPaths(paths: string[]): Promise<unknown> {
  const wanted = [...new Set(paths)].filter((path) => path && !usable(path) && !onPause(path));
  for (const path of wanted) {
    if (coming.has(path)) continue;
    if (!waiting) {
      const batch: string[] = [];
      const done = new Promise<void>((resolve) => window.setTimeout(resolve, 0)).then(async () => {
        waiting = null;
        const requests: Promise<void>[] = [];
        for (let i = 0; i < batch.length; i += PER_REQUEST) requests.push(ask(batch.slice(i, i + PER_REQUEST)));
        await Promise.all(requests).catch((error) => console.warn("Files could not be opened", error));
        for (const path of batch) {
          coming.delete(path);
          if (!usable(path)) refused.set(path, Date.now() + PAUSE_MS);
        }
      });
      waiting = { paths: batch, done };
    }
    waiting.paths.push(path);
    coming.set(path, waiting.done);
  }
  return Promise.all(wanted.map((path) => coming.get(path)));
}

const ADDRESSES = [["img", "src"], ["a", "href"], ["a", "data-video-poster"]] as const;
const hasFiles = (html: string) => html.includes(`/${CHAT_UPLOAD_BUCKET}/`);

function eachAddress(root: ParentNode, visit: (element: Element, attribute: string, address: string) => void) {
  for (const [tag, attribute] of ADDRESSES) {
    for (const element of root.querySelectorAll(`${tag}[${attribute}]`)) visit(element, attribute, element.getAttribute(attribute) || "");
  }
}

function rewrite(html: string, change: (address: string, attribute: string) => string): string {
  if (!hasFiles(html)) return html;
  // A template is inert: nothing in it loads or runs while it is edited.
  const template = document.createElement("template");
  template.innerHTML = html;
  eachAddress(template.content, (element, attribute, address) => {
    const next = change(address, attribute);
    if (next !== address) element.setAttribute(attribute, next);
  });
  return template.innerHTML;
}

function pathsIn(html: string): string[] {
  const paths: string[] = [];
  rewrite(html, (address) => {
    const path = pathOf(address);
    if (path) paths.push(path);
    return address;
  });
  return paths;
}

/** Asks for the addresses of all files in these messages that are not known yet. */
export function openFilesIn(messages: string[]): Promise<unknown> {
  return openPaths(messages.flatMap(pathsIn));
}

/** The message with addresses that open its files. A photo whose address is still on its way stays empty. */
export function withOpenFiles(html: string): string {
  return rewrite(html, (address, attribute) => {
    const path = pathOf(address);
    if (!path || usable(path)) return openFileUrl(address);
    return attribute === "src" && !onPause(path) ? NOTHING_YET : plainFileUrl(address);
  });
}

/** The message as it may be saved. */
export function withPlainFiles(html: string): string {
  return rewrite(html, plainFileUrl);
}

/** Gets the addresses for a message on screen. The number changes when they are there. */
export function useOpenFiles(html: string): number {
  const [version, arrived] = useReducer((count: number) => count + 1, 0);
  useEffect(() => {
    const missing = pathsIn(html).filter((path) => !usable(path) && !onPause(path));
    if (!missing.length) return;
    let gone = false;
    void openPaths(missing).then(() => {
      if (!gone) arrived();
    });
    return () => {
      gone = true;
    };
  }, [html]);
  return version;
}

// An app that stays open for days: the links in the chat get new addresses in time, and photos that failed
// without a connection come after all. Photos that are there stay as they are.
async function renew() {
  const stale: Array<[Element, string, string]> = [];
  eachAddress(document, (element, attribute, address) => {
    const path = pathOf(address);
    if (!path || attribute === "data-video-poster") return;
    if (element instanceof HTMLImageElement && !(element.complete && !element.naturalWidth)) return;
    if (address !== openFileUrl(plainFileUrl(address)) || !usable(path)) stale.push([element, attribute, address]);
  });
  if (!stale.length) return;
  await openPaths(stale.map(([, , address]) => pathOf(address)));
  for (const [element, attribute, address] of stale) {
    if (element.getAttribute(attribute) === address && usable(pathOf(address))) element.setAttribute(attribute, openFileUrl(plainFileUrl(address)));
  }
}

window.setInterval(() => void renew(), RENEW_EVERY_MS);
window.addEventListener("online", () => void renew());
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") void renew();
});
