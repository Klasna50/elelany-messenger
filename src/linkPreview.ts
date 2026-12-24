import { isPhoneApp, WEB_APP_URL } from "./platform";
import { supabase } from "./supabaseClient";

export type LinkPreviewData = { title: string; description: string; site: string; image: string };

// A browser may not read other websites, so the app's own site does it. The
// desktop and phone apps run from their own files and need the full address.
const ENDPOINT = `${window.location.protocol === "https:" && !isPhoneApp ? "" : WEB_APP_URL}/.netlify/functions/link-preview`;

const requests = new Map<string, Promise<LinkPreviewData | null>>();

async function request(url: string): Promise<LinkPreviewData | null> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("Not signed in");

  const response = await fetch(`${ENDPOINT}?url=${encodeURIComponent(url)}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!response.ok) throw new Error(`Link preview failed (${response.status})`);

  const preview = ((await response.json()) as { preview: Partial<LinkPreviewData> | null }).preview;
  if (!preview?.title) return null;
  return {
    title: String(preview.title),
    description: String(preview.description || ""),
    site: String(preview.site || ""),
    image: /^https:\/\//i.test(String(preview.image || "")) ? String(preview.image) : "",
  };
}

/** Null when the page has no preview. Each address is asked for once per launch. */
export function loadLinkPreview(url: string): Promise<LinkPreviewData | null> {
  const known = requests.get(url);
  if (known) return known;
  const pending = request(url).catch(() => {
    requests.delete(url); // A failed connection may work next time.
    return null;
  });
  requests.set(url, pending);
  return pending;
}
