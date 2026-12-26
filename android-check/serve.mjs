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
  } else fs.appendFileSync("/tmp/diary.log", body.split("\n").map((text) => `DIARY app ${text}\n`).join(""));
  answer.writeHead(204, { "access-control-allow-origin": "*" }).end();
})).listen(4173, "0.0.0.0");

http.createServer((request, answer) => read(request, (body) => {
  if (/^\/(face|cabin)\.png$/.test(request.url)) return answer.writeHead(200, { "content-type": "image/png" }).end(fs.readFileSync(`/tmp${request.url}`));
  fs.appendFileSync("/tmp/requests.log", `${request.method} ${request.url} apikey=${request.headers.apikey} ${request.headers["content-type"]} ${body}\n`);
  answer.writeHead(204).end();
})).listen(4599, "0.0.0.0");
