// Temporary: writes down what the app says about itself.
import fs from "node:fs";
import http from "node:http";

http.createServer((request, answer) => {
  let body = "";
  request.on("data", (part) => (body += part));
  request.on("end", () => {
    if (request.url === "/where") {
      fs.writeFileSync("/tmp/where-4173.part", body);
      fs.renameSync("/tmp/where-4173.part", "/tmp/where-4173.json");
    } else fs.appendFileSync("/tmp/diary.log", body.split("\n").map((text) => `DIARY app ${text}\n`).join(""));
    answer.writeHead(204, { "access-control-allow-origin": "*" }).end();
  });
}).listen(4173, "0.0.0.0");
