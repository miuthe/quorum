// Serves the five built sites, each on its own port, with their small server functions.
import { existsSync } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const origins = JSON.parse(await readFile(path.join(root, "config.json"), "utf8")).local;
const local = path.join(root, "secrets.local.json");
const secrets = JSON.parse(await readFile(existsSync(local) ? local : path.join(root, "secrets.example.json"), "utf8"));
const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml",
  ".png": "image/png", ".ttf": "font/ttf", ".md": "text/plain; charset=utf-8",
};

async function body(request) {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  return Buffer.concat(chunks);
}

async function handle(id, request, response) {
  const base = path.join(root, "dist", id);
  const url = new URL(request.url, origins[id]);
  const name = decodeURIComponent(url.pathname);
  if (name.startsWith("/api/")) {
    const file = path.join(base, "functions", "api", `${name.slice(5).replace(/[^a-z]/g, "")}.js`);
    if (!existsSync(file)) { response.writeHead(404).end("Not found"); return; }
    const module = await import(pathToFileURL(file).href);
    const method = request.method[0] + request.method.slice(1).toLowerCase();
    const run = module[`onRequest${method}`];
    if (!run) { response.writeHead(405).end("Method not allowed"); return; }
    const own = secrets[id] || {};
    const env = { SECRET: own.SECRET, POLICY: JSON.stringify(own.POLICY || {}) };
    const data = request.method === "GET" ? undefined : await body(request);
    const reply = await run({ request: new Request(url, { method: request.method, headers: request.headers, body: data }), env });
    response.writeHead(reply.status, Object.fromEntries(reply.headers)).end(Buffer.from(await reply.arrayBuffer()));
    return;
  }
  const folder = path.join(base, "public");
  let file = path.normalize(path.join(folder, name));
  if (!file.startsWith(folder)) { response.writeHead(403).end("Forbidden"); return; }
  if (existsSync(file) && (await stat(file)).isDirectory()) file = path.join(file, "index.html");
  if (!existsSync(file)) { response.writeHead(404).end("Not found"); return; }
  const headers = { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream", "Cache-Control": "no-store" };
  if (file.endsWith(".json")) headers["Access-Control-Allow-Origin"] = "*";
  response.writeHead(200, headers).end(await readFile(file));
}

for (const [id, origin] of Object.entries(origins)) {
  const { hostname, port } = new URL(origin);
  http.createServer((request, response) => {
    handle(id, request, response).catch((error) => {
      console.error(id, request.url, error);
      if (!response.headersSent) response.writeHead(500);
      response.end("Server error");
    });
  }).listen(Number(port), hostname, () => console.log(`${id.padEnd(7)} ${origin}/`));
}
