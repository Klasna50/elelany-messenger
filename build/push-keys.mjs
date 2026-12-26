// The keys that let the website send notifications to phones (netlify/functions/push).
//
//   node build/push-keys.mjs write    hand them from GitHub's secrets to the function
//   node build/push-keys.mjs check    ask Apple and Google whether they work
//
// iPhones need APNS_KEY_P8, APNS_KEY_ID and APPLE_TEAM_ID, Android phones need
// FIREBASE_KEY_JSON. Without its key one kind of phone is left out, the rest works.
// The repository is public and so are its logs: never print any of them.
import { createPrivateKey } from "node:crypto";
import { writeFileSync } from "node:fs";
import { sendToApple } from "../netlify/functions/push/apple.mjs";
import { sendToGoogle } from "../netlify/functions/push/google.mjs";

let failed = false;
function complain(message) {
  console.log(`::error::${message}`);
  failed = true;
  return null;
}

function readAppleKey() {
  const keyId = (process.env.APNS_KEY_ID || "").trim();
  const teamId = (process.env.APPLE_TEAM_ID || "").trim();
  // Only the base64 part matters, so a key pasted without its first and last
  // line, or with its line breaks lost, still works.
  const base64 = (process.env.APNS_KEY_P8 || "").replace(/-----[^-]*-----/g, "").replace(/\\n|\s/g, "");
  if (!keyId && !base64) {
    console.log("::warning::No Apple key for notifications (APNS_KEY_P8, APNS_KEY_ID). iPhones will not be told.");
    return null;
  }
  if (!keyId || !base64 || !teamId) return complain("Empty or missing: APNS_KEY_P8, APNS_KEY_ID or APPLE_TEAM_ID.");
  if (!/^[A-Z0-9]{10}$/i.test(keyId)) return complain("APNS_KEY_ID does not look like a key id, which is 10 letters and numbers.");
  try {
    const key = createPrivateKey({ key: Buffer.from(base64, "base64"), format: "der", type: "pkcs8" });
    return { teamId, keyId, key: key.export({ type: "pkcs8", format: "pem" }) };
  } catch {
    return complain("APNS_KEY_P8 is not a readable key. It must be the full text of the AuthKey_….p8 file.");
  }
}

function readGoogleKey() {
  const text = (process.env.FIREBASE_KEY_JSON || "").trim();
  if (!text) {
    console.log("::warning::No Google key for notifications (FIREBASE_KEY_JSON). Android phones will not be told.");
    return null;
  }
  try {
    const { project_id, client_email, private_key } = JSON.parse(text);
    createPrivateKey(private_key);
    return { project_id, client_email, private_key };
  } catch {
    return complain("FIREBASE_KEY_JSON is not a service account key. It must be the full text of the .json file from Firebase, Project settings, Service accounts.");
  }
}

const apple = readAppleKey();
const google = readGoogleKey();

// A phone that does not exist: whoever knows the key complains about the phone.
async function check() {
  if (apple) {
    const [answer] = await sendToApple([{ token: "0".repeat(64), headers: {}, payload: { aps: { badge: 0 } } }], apple);
    if (answer === "gone") console.log("The Apple key for notifications works.");
    else complain(`The Apple key for notifications does not work. ${answer}`);
  }
  if (google) {
    const [answer] = await sendToGoogle([{ token: "nobody", data: { kind: "check" } }], google);
    if (answer === "gone") console.log("The Google key for notifications works.");
    else complain(`The Google key for notifications does not work. ${answer}`);
  }
}

const command = process.argv[2];
if (command === "check") {
  await check();
} else if (command === "write") {
  const text = `export const APPLE_KEY = ${JSON.stringify(apple)};\nexport const GOOGLE_KEY = ${JSON.stringify(google)};\n`;
  writeFileSync("netlify/functions/push/generated-keys.mjs", text, { mode: 0o600 });
  console.log(`Notifications: iPhone ${apple ? "yes" : "no"}, Android ${google ? "yes" : "no"}.`);
} else {
  complain("Usage: push-keys.mjs write | check");
}
process.exitCode = failed ? 1 : 0;
