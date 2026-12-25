// Temporary: serves the websites with made-up chats, and writes down what the pages say about themselves.
import fs from "node:fs";
import http from "node:http";
import path from "node:path";

const TYPES = { ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".html": "text/html; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json" };
const [root, here] = process.argv.slice(2);

for (const [name, port] of [["new", 4173], ["released", 4174], ["plain", 4175], ["nozoom", 4176]]) {
  http.createServer((request, answer) => {
    const url = request.url.split("?")[0];
    if (!/^\/(where|diary)$/.test(url)) fs.appendFileSync("/tmp/requests.log", `REQUEST ${new Date().toISOString().slice(11, 19)} ${port} ${request.method} ${url} ${(request.headers["user-agent"] || "").slice(-60)}\n`);
    if (request.method === "POST") {
      let body = "";
      request.on("data", (part) => (body += part));
      request.on("end", () => {
        if (url === "/where") {
          const site = JSON.parse(body).standalone ? `${port}-app` : port;
          fs.writeFileSync(`/tmp/where-${site}.part`, body);
          fs.renameSync(`/tmp/where-${site}.part`, `/tmp/where-${site}.json`);
        } else fs.appendFileSync("/tmp/diary.log", body.split("\n").map((text) => `DIARY ${name} ${text}\n`).join(""));
        answer.writeHead(204).end();
      });
      return;
    }
    const isPage = url === "/" || url === "/index.html";
    const file = url === "/watch.js" ? path.join(here, "watch.js") : path.join(root, name, isPage ? "index.html" : url);
    if (!fs.existsSync(file)) return void answer.writeHead(404).end();
    const type = TYPES[path.extname(file)] || "application/octet-stream";
    const data = isPage ? fs.readFileSync(file, "utf8").replace("<head>", '<head><script src="/watch.js"></script>') : fs.readFileSync(file);
    answer.writeHead(200, { "content-type": type, "cache-control": "no-store" }).end(data);
  }).listen(port, "0.0.0.0");
}
console.log("serving");
