import http from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join, normalize } from "node:path";

export const isLoopbackHost = host => /^(127\.0\.0\.1|localhost)(:\d+)?$/i.test(host ?? "");
const root = dirname(fileURLToPath(import.meta.url));
const repo = normalize(join(root, "../.."));
const files = new Map([
  ["/", [join(root, "index.html"), "text/html; charset=utf-8"]],
  ["/client.mjs", [join(root, "client.mjs"), "text/javascript; charset=utf-8"]],
  ["/browser-transport.mjs", [join(root, "browser-transport.mjs"), "text/javascript; charset=utf-8"]],
  ["/core.mjs", [join(root, "core.mjs"), "text/javascript; charset=utf-8"]],
  ["/web/dist/a9-protocol.js", [join(repo, "web/dist/a9-protocol.js"), "text/javascript; charset=utf-8"]],
  ["/web/dist/a9-polling-offline.js", [join(repo, "web/dist/a9-polling-offline.js"), "text/javascript; charset=utf-8"]],
  ["/web/dist/devices.js", [join(repo, "web/dist/devices.js"), "text/javascript; charset=utf-8"]]
]);
export function requestAllowed(request) { return isLoopbackHost(request.headers.host); }
export function startServer(port = 18766) {
  const server = http.createServer(async (request, response) => {
    if (!requestAllowed(request)) { response.writeHead(403).end("Loopback Host header required.\n"); return; }
    const entry = files.get(new URL(request.url, "http://127.0.0.1").pathname);
    if (!entry) { response.writeHead(404).end("Not found.\n"); return; }
    try { response.writeHead(200, { "content-type": entry[1], "cache-control": "no-store", "x-content-type-options": "nosniff" }); response.end(await readFile(entry[0])); }
    catch { response.writeHead(500).end("Unavailable.\n"); }
  });
  server.listen(port, "127.0.0.1", () => console.log(`QA only: http://127.0.0.1:${port}/`));
  return server;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) startServer();
