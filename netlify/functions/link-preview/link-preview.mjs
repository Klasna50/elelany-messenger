// GET /.netlify/functions/link-preview?url=…  (signed-in Elelany users only)
import { getLinkPreview } from "./preview.mjs";
// Written by `npm run build` (see vite.config.ts); public values, not secrets.
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "./generated-config.mjs";

// The desktop apps call this from file://, so any origin may ask. Access is
// decided by the sign-in token, never by cookies.
const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization",
  "access-control-max-age": "86400",
};

const reply = (statusCode, data, cacheControl = "no-store") => ({
  statusCode,
  headers: { ...CORS, "content-type": "application/json; charset=utf-8", "cache-control": cacheControl },
  body: JSON.stringify(data),
});

async function isSignedIn(authorization) {
  if (!/^Bearer \S+$/.test(authorization)) return false;
  const response = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: SUPABASE_ANON_KEY, authorization },
    signal: AbortSignal.timeout(2500),
  });
  return response.ok;
}

export async function handler(event) {
  if (event.httpMethod === "OPTIONS") return { statusCode: 204, headers: CORS, body: "" };
  if (event.httpMethod !== "GET") return reply(405, { error: "Not allowed" });

  const address = event.queryStringParameters?.url || "";
  if (!address || address.length > 2000) return reply(400, { error: "Missing address" });

  try {
    if (!(await isSignedIn(event.headers.authorization || ""))) return reply(401, { error: "Sign in first" });
  } catch {
    return reply(503, { error: "Try again later" });
  }

  try {
    const preview = await getLinkPreview(address);
    return reply(200, { preview }, `private, max-age=${preview ? 86400 : 3600}`);
  } catch {
    // Unreachable, too slow, refused or malformed: the chat shows the plain link.
    return reply(200, { preview: null }, "private, max-age=600");
  }
}
