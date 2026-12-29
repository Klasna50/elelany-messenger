// Talks to App Store Connect for .github/workflows/testflight.yml.
//
//   node build/app-store-connect.mjs prepare             check the key and register the app id for notifications
//   node build/app-store-connect.mjs mask                hide names and emails in the log
//   node build/app-store-connect.mjs key-file <path>     write the key where xcodebuild can read it
//   node build/app-store-connect.mjs testers <build>     wait for the build and invite the account holder
//
// Needs ASC_KEY_ID, ASC_ISSUER_ID and ASC_KEY_P8, a team key with Admin access.
// The repository is public and so are its logs: never print names or emails.
import { createPrivateKey, sign } from "node:crypto";
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";

const { appId: BUNDLE_ID, appName: APP_NAME } = JSON.parse(readFileSync("capacitor.config.json", "utf8"));
const { version: VERSION } = JSON.parse(readFileSync("package.json", "utf8"));
const GROUP_NAME = "Elelany team";

function fail(message) {
  console.log(`::error::${message}`);
  process.exit(1);
}

function readKey() {
  const keyId = (process.env.ASC_KEY_ID || "").trim();
  const issuerId = (process.env.ASC_ISSUER_ID || "").trim();
  // Only the base64 part matters, so a key pasted without its first and last
  // line, or with its line breaks lost, still works.
  const base64 = (process.env.ASC_KEY_P8 || "").replace(/-----[^-]*-----/g, "").replace(/\\n|\s/g, "");
  const missing = [["ASC_KEY_ID", keyId], ["ASC_ISSUER_ID", issuerId], ["ASC_KEY_P8", base64]].filter(([, value]) => !value);
  if (missing.length) fail(`Empty or missing GitHub secret: ${missing.map(([name]) => name).join(", ")}.`);
  if (/^[0-9a-f-]{36}$/i.test(keyId)) fail("ASC_KEY_ID holds an issuer id. The key id is the short one, about 10 characters.");
  if (!/^[0-9a-f-]{36}$/i.test(issuerId)) fail("ASC_ISSUER_ID does not look like an issuer id, which is 36 characters with dashes.");
  try {
    const privateKey = createPrivateKey({ key: Buffer.from(base64, "base64"), format: "der", type: "pkcs8" });
    return { keyId, issuerId, privateKey };
  } catch {
    return fail("ASC_KEY_P8 is not a readable key. It must be the full text of the AuthKey_….p8 file.");
  }
}

const key = readKey();

function token() {
  const now = Math.floor(Date.now() / 1000);
  const part = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const body = `${part({ alg: "ES256", kid: key.keyId, typ: "JWT" })}.${part({ iss: key.issuerId, iat: now - 30, exp: now + 600, aud: "appstoreconnect-v1" })}`;
  return `${body}.${sign("sha256", Buffer.from(body), { key: key.privateKey, dsaEncoding: "ieee-p1363" }).toString("base64url")}`;
}

const wait = (seconds) => new Promise((resolve) => setTimeout(resolve, seconds * 1000));

/** Answers { status, data }. Statuses in `accept` are the caller's to handle; any other failure ends the run. */
async function api(method, path, body, accept = []) {
  for (let attempt = 1; ; attempt += 1) {
    let response;
    try {
      response = await fetch(`https://api.appstoreconnect.apple.com${path}`, {
        method,
        headers: { authorization: `Bearer ${token()}`, "content-type": "application/json" },
        body: body && JSON.stringify({ data: body }),
      });
    } catch (error) {
      if (attempt < 4) { await wait(attempt * 5); continue; }
      return fail(`App Store Connect cannot be reached: ${error.message}`);
    }
    const answer = await response.json().catch(() => ({}));
    if (response.ok || accept.includes(response.status)) return { status: response.status, data: answer.data };
    if ((response.status === 429 || response.status >= 500) && attempt < 4) { await wait(attempt * 10); continue; }
    const reasons = (answer.errors || []).map((error) => `${error.code}: ${error.detail || error.title}`).join(" | ");
    return fail(`${method} ${path.split("?")[0]} answered ${response.status}. ${reasons}`);
  }
}

/** GitHub replaces these words with *** in everything the job prints from here on. */
async function mask() {
  const users = (await api("GET", "/v1/users?limit=200")).data;
  const certificates = (await api("GET", "/v1/certificates?limit=200", undefined, [403])).data || [];
  // GitHub hides the secrets as they were pasted, spaces included; these are the clean ones.
  const words = new Set([key.keyId, key.issuerId]);
  for (const { attributes } of users) {
    words.add(attributes.username).add(attributes.firstName).add(attributes.lastName);
    words.add(`${attributes.firstName} ${attributes.lastName}`);
  }
  for (const { attributes } of certificates) words.add(attributes.displayName);
  for (const word of words) if (word && word.length > 2) console.log(`::add-mask::${word}`);
  return users;
}

async function findApp() {
  const apps = (await api("GET", `/v1/apps?filter[bundleId]=${BUNDLE_ID}&limit=200`)).data;
  return apps.find((app) => app.attributes.bundleId === BUNDLE_ID);
}

/** The app may only ask for notifications once Apple knows that it wants to. */
async function allowNotifications(id) {
  const allowed = (await api("GET", `/v1/bundleIds/${id.id}/bundleIdCapabilities`)).data; // takes no limit
  if (allowed.some(({ attributes }) => attributes.capabilityType === "PUSH_NOTIFICATIONS")) {
    console.log("It may use notifications.");
    return;
  }
  await api("POST", "/v1/bundleIdCapabilities", {
    type: "bundleIdCapabilities",
    attributes: { capabilityType: "PUSH_NOTIFICATIONS" },
    relationships: { bundleId: { data: { type: "bundleIds", id: id.id } } },
  });
  console.log("It may use notifications from now on.");
}

async function prepare() {
  await mask();
  console.log("The Apple key works.");

  const ids = (await api("GET", `/v1/bundleIds?filter[identifier]=${BUNDLE_ID}&limit=200`)).data;
  let id = ids.find(({ attributes }) => attributes.identifier === BUNDLE_ID);
  if (id) {
    console.log(`${BUNDLE_ID} is already registered with Apple.`);
  } else {
    id = (await api("POST", "/v1/bundleIds", { type: "bundleIds", attributes: { identifier: BUNDLE_ID, name: APP_NAME, platform: "IOS" } })).data;
    console.log(`Registered ${BUNDLE_ID} with Apple.`);
  }
  await allowNotifications(id);

  const app = await findApp();
  console.log(app ? "The app exists in App Store Connect." : "::warning::The app does not exist in App Store Connect yet. Apple only lets a person create it, on the website. Until then the app is signed but not uploaded.");
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `destination=${app && process.env.SEND !== "false" ? "upload" : "export"}\n`);
}

async function inviteAccountHolder(app, users) {
  const groups = (await api("GET", `/v1/apps/${app.id}/betaGroups?limit=200`)).data;
  let group = groups.find(({ attributes }) => attributes.isInternalGroup && attributes.hasAccessToAllBuilds);
  if (!group) {
    group = (await api("POST", "/v1/betaGroups", {
      type: "betaGroups",
      attributes: { name: GROUP_NAME, isInternalGroup: true, hasAccessToAllBuilds: true },
      relationships: { app: { data: { type: "apps", id: app.id } } },
    })).data;
    console.log("Created the group of testers.");
  }

  const holder = users.find(({ attributes }) => attributes.roles.includes("ACCOUNT_HOLDER"));
  if (!holder) return fail("The Apple account lists no account holder.");
  const { username: email, firstName, lastName } = holder.attributes;
  const testers = (await api("GET", `/v1/betaGroups/${group.id}/betaTesters?limit=200`)).data;
  if (testers.some(({ attributes }) => attributes.email?.toLowerCase() === email.toLowerCase())) {
    console.log("The account holder is already a tester.");
    return;
  }

  const groupLink = { data: [{ type: "betaGroups", id: group.id }] };
  const { status } = await api("POST", "/v1/betaTesters", {
    type: "betaTesters",
    attributes: { email, firstName, lastName },
    relationships: { betaGroups: groupLink },
  }, [409]);
  if (status === 409) {
    const known = (await api("GET", `/v1/betaTesters?filter[email]=${encodeURIComponent(email)}&limit=1`)).data[0];
    if (!known) return fail("Apple refused the account holder as a tester.");
    await api("POST", `/v1/betaGroups/${group.id}/relationships/betaTesters`, [{ type: "betaTesters", id: known.id }]);
  }
  console.log("Invited the account holder as a tester.");
}

async function testers(buildNumber) {
  const users = await mask();
  const app = await findApp();
  if (!app) return fail("The app does not exist in App Store Connect.");
  await inviteAccountHolder(app, users);

  const query = `filter[app]=${app.id}&filter[version]=${buildNumber}&filter[preReleaseVersion.version]=${VERSION}&limit=1`;
  let last = "";
  for (let minute = 0; minute < 60; minute += 1) {
    const build = (await api("GET", `/v1/builds?${query}`)).data[0];
    let state = build?.attributes.processingState || "NOT LISTED YET";
    if (state === "FAILED" || state === "INVALID") return fail(`Apple refused build ${buildNumber}: ${state}. The reason is in an email to the account holder.`);
    if (state === "VALID") {
      const detail = (await api("GET", `/v1/builds/${build.id}/buildBetaDetail`)).data;
      state = detail.attributes.internalBuildState;
      // READY_FOR_BETA_TESTING: Apple gives it to the testers a moment later.
      if (state === "IN_BETA_TESTING") {
        console.log(`Build ${VERSION} (${buildNumber}) is in TestFlight: ${state}.`);
        return;
      }
      if (state === "MISSING_EXPORT_COMPLIANCE" || state === "PROCESSING_EXCEPTION") return fail(`TestFlight holds build ${buildNumber} back: ${state}.`);
    }
    if (state !== last) console.log(`${new Date().toISOString()} ${state}`);
    last = state;
    await wait(60);
  }
  return fail("Apple is still working on the build after an hour.");
}

const [command, argument] = process.argv.slice(2);
if (command === "prepare") await prepare();
else if (command === "mask") await mask();
else if (command === "key-file") writeFileSync(argument, key.privateKey.export({ type: "pkcs8", format: "pem" }), { mode: 0o600 });
else if (command === "testers" && argument) await testers(argument);
else fail("Usage: app-store-connect.mjs prepare | mask | key-file <path> | testers <build>");
