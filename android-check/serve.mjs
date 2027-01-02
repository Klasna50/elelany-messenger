// Temporary: writes down what the app says about itself (4173), and plays the server (4599).
import fs from "node:fs";
import http from "node:http";

const read = (request, done) => {
  let body = "";
  request.on("data", (part) => (body += part));
  request.on("end", () => done(body));
};

http.createServer((request, answer) => read(request, (body) => {
  if (request.url === "/where") {
    fs.writeFileSync("/tmp/where-4173.part", body);
    fs.renameSync("/tmp/where-4173.part", "/tmp/where-4173.json");
  } else if (request.url === "/todo") {
    // What the walk wants the page to do, once.
    const text = fs.existsSync("/tmp/todo") ? fs.readFileSync("/tmp/todo", "utf8") : "";
    if (text) fs.unlinkSync("/tmp/todo");
    return answer.writeHead(200, { "access-control-allow-origin": "*", "content-type": "text/plain" }).end(text);
  } else if (request.url.startsWith("/files/")) {
    // Films, with parts, as the real storage gives them.
    const file = `/tmp/files/${request.url.split("?")[0].split("/").pop()}`, head = { "access-control-allow-origin": "*", "accept-ranges": "bytes", "content-type": file.endsWith("mov") ? "video/quicktime" : "video/mp4" };
    fs.appendFileSync("/tmp/diary.log", `DIARY FILM asked for ${file.split("/").pop()} ${request.method} ${request.headers.range || "all"}\n`);
    if (!fs.existsSync(file)) return answer.writeHead(404, head).end();
    const all = fs.readFileSync(file), [, from, to] = /bytes=(\d+)-(\d*)/.exec(request.headers.range || "") || [];
    if (!from) return answer.writeHead(200, { ...head, "content-length": all.length }).end(all);
    const part = all.subarray(+from, to ? +to + 1 : all.length);
    return answer.writeHead(206, { ...head, "content-length": part.length, "content-range": `bytes ${from}-${+from + part.length - 1}/${all.length}` }).end(part);
  } else fs.appendFileSync("/tmp/diary.log", body.split("\n").map((text) => `DIARY app ${text}\n`).join(""));
  answer.writeHead(204, { "access-control-allow-origin": "*" }).end();
})).listen(4173, "0.0.0.0");

http.createServer((request, answer) => read(request, (body) => {
  if (/^\/(face|cabin)\.png$/.test(request.url)) return answer.writeHead(200, { "content-type": "image/png" }).end(fs.readFileSync(`/tmp${request.url}`));
  fs.appendFileSync("/tmp/requests.log", `${request.method} ${request.url} apikey=${request.headers.apikey} ${request.headers["content-type"]} ${body}\n`);
  answer.writeHead(204).end();
})).listen(4599, "0.0.0.0");
