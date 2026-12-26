// The keys for notifications on phones. They live in GitHub's secrets.
//
//   node build/push-keys.mjs check      ask Apple and Google whether they work
//   node build/push-keys.mjs website    hand them to the function that sends (netlify/functions/push)
//   node build/push-keys.mjs android    hand the Android app what it needs to receive
//
// Sending needs APNS_KEY_P8, APNS_KEY_ID and APPLE_TEAM_ID for iPhones and
// FIREBASE_KEY_JSON for Android phones; receiving on Android GOOGLE_SERVICES_JSON.
// Without its key one kind of phone is left out and the rest works.
// The repository is public and so are its logs: never print any of them.
import { createPrivateKey } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { sendToApple } from "../netlify/functions/push/apple.mjs";
import { sendToGoogle } from "../netlify/functions/push/google.mjs";

const { appId: APP_ID } = JSON.parse(readFileSync("capacitor.config.json", "utf8"));

let failed = false;
function complain(message) {
  console.log(`::error::${message}`);
  failed = true;
  return null;
}

function secret(name, whoIsLeftOut) {
  const value = (process.env[name] || "").trim();
  if (!value) console.log(`::warning::The secret ${name} is empty or missing. ${whoIsLeftOut}`);
  return value;
}

function readAppleKey() {
  const text = secret("APNS_KEY_P8", "iPhones will not be told.");
  if (!text) return null;
  const keyId = (process.env.APNS_KEY_ID || "").trim();
  const teamId = (process.env.APPLE_TEAM_ID || "").trim();
  if (!/^[A-Z0-9]{10}$/i.test(keyId)) return complain("APNS_KEY_ID does not look like a key id, which is 10 letters and numbers.");
  if (!teamId) return complain("APPLE_TEAM_ID is empty or missing.");
  try {
    // Only the base64 part matters, so a key pasted without its first and last
    // line, or with its line breaks lost, still works.
    const base64 = text.replace(/-----[^-]*-----/g, "").replace(/\\n|\s/g, "");
    const key = createPrivateKey({ key: Buffer.from(base64, "base64"), format: "der", type: "pkcs8" });
    return { teamId, keyId, key: key.export({ type: "pkcs8", format: "pem" }) };
  } catch {
    return complain("APNS_KEY_P8 is not a readable key. It must be the full text of the AuthKey_….p8 file.");
  }
}

function readGoogleKey() {
  const text = secret("FIREBASE_KEY_JSON", "Android phones will not be told.");
  if (!text) return null;
  try {
    const { project_id, client_email, private_key } = JSON.parse(text);
    createPrivateKey(private_key);
    return { project_id, client_email, private_key };
  } catch {
    return complain("FIREBASE_KEY_JSON is not a key. It must be the full text of the file from Firebase, Project settings, Service accounts.");
  }
}

function readAndroidConfig() {
  const text = secret("GOOGLE_SERVICES_JSON", "The Android app will not get notifications.");
  if (!text) return null;
  try {
    const config = JSON.parse(text);
    const names = config.client.map((client) => client.client_info.android_client_info.package_name);
    if (!names.includes(APP_ID)) return complain(`GOOGLE_SERVICES_JSON is for another app. In Firebase the Android package name must be ${APP_ID}.`);
    return { project: config.project_info.project_id, text };
  } catch {
    return complain("GOOGLE_SERVICES_JSON is not readable. It must be the full text of google-services.json from Firebase.");
  }
}

const command = process.argv[2];

if (command === "check") {
  // A phone that does not exist: whoever accepts the key complains about the phone.
  const apple = readAppleKey();
  if (apple) {
    const [answer] = await sendToApple([{ token: "0".repeat(64), headers: {}, payload: { aps: { badge: 0 } } }], apple);
    if (answer === "gone") console.log("The Apple key for notifications works.");
    else complain(`The Apple key for notifications does not work. ${answer}`);
  }
  const google = readGoogleKey();
  if (google) {
    const [answer] = await sendToGoogle([{ token: "nobody", data: { kind: "check" } }], google);
    if (answer === "gone") console.log("The Google key for notifications works.");
    else complain(`The Google key for notifications does not work. ${answer}`);
  }
  const android = readAndroidConfig();
  if (android && google && android.project !== google.project_id) complain("GOOGLE_SERVICES_JSON and FIREBASE_KEY_JSON are from two different Firebase projects.");
  else if (android) console.log("The Android app can get notifications.");
} else if (command === "website") {
  const apple = readAppleKey();
  const google = readGoogleKey();
  const text = `export const APPLE_KEY = ${JSON.stringify(apple)};\nexport const GOOGLE_KEY = ${JSON.stringify(google)};\n`;
  writeFileSync("netlify/functions/push/generated-keys.mjs", text, { mode: 0o600 });
} else if (command === "android") {
  const android = readAndroidConfig();
  if (android) writeFileSync("android/app/google-services.json", android.text);
} else {
  complain("Usage: push-keys.mjs check | website | android");
}
process.exitCode = failed ? 1 : 0;
