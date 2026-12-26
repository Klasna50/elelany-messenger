// POST /.netlify/functions/push {"job": "…"}
//
// Called by the database when something happened that people should hear about on
// their phones (supabase/push-notifications.sql). It only sends the number of a
// job. What happened and which phones to tell has to be asked for with that
// number, so a call from anybody else finds nothing.
import { sendToApple } from "./apple.mjs";
import { sendToGoogle } from "./google.mjs";
import { forApple, forGoogle } from "./notification.mjs";
// Written by `npm run build` (see vite.config.ts); public values, not secrets.
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "./generated-config.mjs";
// Written by build/push-keys.mjs just before publishing. These are secrets.
import { APPLE_KEY, GOOGLE_KEY } from "./generated-keys.mjs";

const JOB = /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i;
const wait = (seconds) => new Promise((resolve) => setTimeout(resolve, seconds * 1000));

async function askDatabase(name, details) {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: { apikey: SUPABASE_ANON_KEY, "content-type": "application/json" },
    body: JSON.stringify(details),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`${name} answered ${response.status}`);
  return response.status === 204 ? null : response.json();
}

async function tell(phones, news, prepare, send, key) {
  if (!key || !phones.length) return;
  const answers = await send(phones.map((phone) => prepare(news, phone)), key);
  await Promise.all(
    answers.map(async (answer, index) => {
      if (answer === "gone") await askDatabase("forget_push_device", { device_token: phones[index].token });
      else if (answer !== "sent") console.error(`${news.kind}: ${answer}`);
    })
  );
}

async function work(job) {
  // A second look may be needed: a call rings once more, or somebody seemed to
  // be reading at a computer.
  for (let round = 1; round <= 3; round += 1) {
    const news = await askDatabase("take_push_job", { job_id: job });
    if (!news) return;
    const phones = (kind) => news.devices.filter((device) => device.kind === kind);
    await Promise.all([
      tell(phones("apns"), news, forApple, sendToApple, APPLE_KEY),
      tell(phones("fcm"), news, forGoogle, sendToGoogle, GOOGLE_KEY),
    ]);
    if (!news.wait) return;
    await wait(news.wait);
  }
}

export default async function push(request, context) {
  if (request.method !== "POST") return new Response(null, { status: 405 });
  const { job } = await request.json().catch(() => ({}));
  if (!JOB.test(job)) return new Response(null, { status: 400 });

  // The database does not wait for the end of it.
  const working = work(job).catch((error) => console.error(error.message));
  if (context?.waitUntil) context.waitUntil(working);
  else await working;
  return new Response(null, { status: 202 });
}
