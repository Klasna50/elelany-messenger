// Sends notifications to Android phones through Google (Firebase Cloud Messaging).
import { sign } from "node:crypto";

const GOOGLE = { login: "https://oauth2.googleapis.com/token", messages: "https://fcm.googleapis.com" };
// "server" in the account sends everything to another place, in tests.
const TIMEOUT_MS = 10_000;

const encoded = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

let pass = { validUntil: 0, text: null };

async function signIn(account) {
  const now = Math.floor(Date.now() / 1000);
  const body = `${encoded({ alg: "RS256", typ: "JWT" })}.${encoded({
    iss: account.client_email,
    scope: "https://www.googleapis.com/auth/firebase.messaging",
    aud: GOOGLE.login,
    iat: now,
    exp: now + 3600,
  })}`;
  const signature = sign("sha256", Buffer.from(body), account.private_key).toString("base64url");
  const response = await fetch((account.server || GOOGLE).login, {
    method: "POST",
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${body}.${signature}` }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const answer = await response.json().catch(() => ({}));
  if (!answer.access_token) throw new Error(`to the sign-in: ${response.status} ${answer.error || ""}`.trim());
  return answer.access_token;
}

// Google's pass is good for an hour, for all phones.
function passFor(account) {
  if (Date.now() >= pass.validUntil) {
    pass = { validUntil: Date.now() + 50 * 60_000, text: signIn(account) };
    pass.text.catch(() => (pass = { validUntil: 0, text: null }));
  }
  return pass.text;
}

async function send(message, account) {
  try {
    const authorization = `Bearer ${await passFor(account)}`;
    const response = await fetch(`${(account.server || GOOGLE).messages}/v1/projects/${account.project_id}/messages:send`, {
      method: "POST",
      headers: { authorization, "content-type": "application/json" },
      body: JSON.stringify({ message }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (response.ok) return { status: 200, reason: "" };
    const { error = {} } = await response.json().catch(() => ({}));
    const reason = (error.details || []).find((detail) => detail.errorCode)?.errorCode || error.status || "";
    return { status: response.status, reason, message: error.message || "" };
  } catch (error) {
    return { status: 0, reason: "", message: error.message };
  }
}

/** Sends every message and answers for each one with "sent", "gone" or Google's complaint. */
export async function sendToGoogle(messages, account) {
  return Promise.all(
    messages.map(async (message) => {
      for (let attempt = 1; ; attempt += 1) {
        const { status, reason, message: complaint } = await send(message, account);
        if (status === 200) return "sent";
        if (reason === "UNREGISTERED" || reason === "SENDER_ID_MISMATCH" || /registration token/i.test(complaint)) return "gone";
        if (attempt === 2 || (status && status !== 429 && status < 500)) return ["Google answered", status || "nothing", reason, complaint].filter(Boolean).join(" ");
        await wait(1000);
      }
    })
  );
}
