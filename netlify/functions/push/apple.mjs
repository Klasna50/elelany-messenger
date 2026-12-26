// Sends notifications to iPhones through Apple.
import { sign } from "node:crypto";
import http2 from "node:http2";

const APPLE = "https://api.push.apple.com";
const APP_ID = "com.elelany.messenger";
const TIMEOUT_MS = 10_000;

const encoded = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

let pass = { issuedAt: 0, text: "" };

// Apple wants the same pass to be used for at least 20 and at most 60 minutes.
// Several copies of this function may run, so they all count from the same half hour.
function passFor({ teamId, keyId, key }) {
  const now = Math.floor(Date.now() / 1000) - 60;
  const issuedAt = now - (now % 1800);
  if (pass.issuedAt !== issuedAt) {
    const body = `${encoded({ alg: "ES256", kid: keyId })}.${encoded({ iss: teamId, iat: issuedAt })}`;
    const signature = sign("sha256", Buffer.from(body), { key, dsaEncoding: "ieee-p1363" });
    pass = { issuedAt, text: `${body}.${signature.toString("base64url")}` };
  }
  return pass.text;
}

function send(session, authorization, { token, headers, payload }) {
  return new Promise((resolve) => {
    const stream = session.request({
      ":method": "POST",
      ":path": `/3/device/${token}`,
      authorization,
      "apns-topic": APP_ID,
      "apns-push-type": "alert",
      ...headers,
    });
    let status = 0;
    let answer = "";
    stream.setEncoding("utf8");
    stream.setTimeout(TIMEOUT_MS, () => stream.close());
    stream.on("response", (received) => (status = received[":status"]));
    stream.on("data", (chunk) => (answer += chunk));
    stream.on("error", () => undefined); // "close" follows
    stream.on("close", () => {
      let reason = "";
      try {
        reason = JSON.parse(answer || "{}").reason || "";
      } catch {
        // Not from Apple itself.
      }
      resolve({ status, reason });
    });
    stream.end(JSON.stringify(payload));
  });
}

async function sendAll(pushes, keys) {
  const session = http2.connect(keys.server || APPLE); // another one only in tests
  session.on("error", () => undefined); // every request reports it as well
  session.setTimeout(TIMEOUT_MS, () => session.destroy());
  try {
    const authorization = `bearer ${passFor(keys)}`;
    return await Promise.all(pushes.map((push) => send(session, authorization, push)));
  } finally {
    session.close();
  }
}

/**
 * Sends every push ({ token, headers, payload }) and answers for each one with
 * "sent", "gone" (that phone does not have the app any more) or Apple's complaint.
 */
export async function sendToApple(pushes, keys) {
  const results = new Array(pushes.length).fill("");
  let left = pushes.map((_, index) => index);

  for (let attempt = 1; left.length && attempt <= 2; attempt += 1) {
    if (attempt > 1) await wait(1000);
    const answers = await sendAll(left.map((index) => pushes[index]), keys);
    left = left.filter((index, position) => {
      const { status, reason } = answers[position];
      if (status === 200) results[index] = "sent";
      else if (status === 410 || reason === "BadDeviceToken" || reason === "DeviceTokenNotForTopic") results[index] = "gone";
      else results[index] = `Apple answered ${status || "nothing"} ${reason}`.trim();
      return !status || status === 429 || status >= 500;
    });
  }
  return results;
}
