// Temporary: plays Apple and the server for the simulated iPhone.
//   node helper.mjs <simulated phone>
// The walk leaves files in /tmp/asks: NN.json is news as the database tells it, and goes to the phone
// the way the real function would send it. What the phone sends to the server lands in /tmp/asks/requests.log.
import { execFile } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { forApple } from "../netlify/functions/push/notification.mjs";

const phone = process.argv[2];
const folder = "/tmp/asks";
mkdirSync(folder, { recursive: true });
const say = (...words) => console.log(`HELPER ${new Date().toISOString().slice(11, 23)}`, ...words);

createServer((request, answer) => {
  let body = "";
  request.on("data", (chunk) => (body += chunk));
  request.on("end", () => {
    const line = `${request.method} ${request.url} apikey=${request.headers.apikey} ${request.headers["content-type"]} ${body}`;
    say("request", line);
    appendFileSync(`${folder}/requests.log`, `${line}\n`);
    answer.writeHead(204).end();
    // A ring that was on its way already when the call was declined.
    if (request.url.endsWith("/decline_call")) setTimeout(() => push(lastRing, "one more ring"), 1000);
  });
}).listen(4599, () => say("listens"));

let lastRing = "";
const push = (file, what, then = () => {}) =>
  execFile("xcrun", ["simctl", "push", phone, "com.elelany.messenger", file], (error, out, trouble) => {
    say(what, error ? `FAILED ${trouble}` : out.trim(), readFileSync(file, "utf8"));
    then(error);
  });

const seen = new Set();
setInterval(() => {
  for (const name of readdirSync(folder)) {
    if (!name.endsWith(".json") || seen.has(name)) continue;
    let ask;
    try { ask = JSON.parse(readFileSync(`${folder}/${name}`, "utf8")); } catch { continue; } // still being written
    seen.add(name);
    const { payload } = forApple(ask.news, { token: "x", unread: ask.unread });
    writeFileSync(`${folder}/${name}.apns`, JSON.stringify(payload));
    if (ask.news.kind === "incoming-call") lastRing = `${folder}/${name}.apns`;
    push(`${folder}/${name}.apns`, `${name} ${ask.news.kind}`, (error) => writeFileSync(`${folder}/${name}.done`, error ? "failed" : "sent"));
  }
  if (existsSync(`${folder}/stop`)) process.exit(0);
}, 100);
