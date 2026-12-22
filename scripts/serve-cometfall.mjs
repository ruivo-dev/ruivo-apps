#!/usr/bin/env node
/**
 * scripts/serve-cometfall.mjs - LAN dev server for Abyssfall.
 *
 * Serves apps/cometfall on every interface with no caching, so a Steam Deck,
 * phone or console browser on the same network always reloads the latest
 * files. Development only: there is no auth, so keep it on a trusted network.
 *
 *   node scripts/serve-cometfall.mjs [--port 8080]
 */

import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const args = process.argv.slice(2);
const portIndex = args.indexOf("--port");
const port = portIndex >= 0 ? Number(args[portIndex + 1]) || 8080 : 8080;

const root = path.resolve(import.meta.dirname, "..", "apps", "cometfall");
const mime = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".json": "application/json",
  ".png": "image/png",
  ".webp": "image/webp",
};

const server = http.createServer((req, res) => {
  const urlPath = decodeURIComponent(req.url.split("?")[0]);
  let file = path.resolve(root, "." + urlPath);
  if (urlPath.endsWith("/")) file = path.join(file, "index.html");
  if ((file !== root && !file.startsWith(root + path.sep)) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404, { "content-type": "text/plain" });
    res.end("not found");
    return;
  }
  res.writeHead(200, {
    "content-type": mime[path.extname(file)] || "application/octet-stream",
    "cache-control": "no-store",
  });
  fs.createReadStream(file).pipe(res);
});

function lanAddresses() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const entry of list ?? []) {
      if (entry.family === "IPv4" && !entry.internal) out.push(entry.address);
    }
  }
  return out;
}

server.listen(port, "0.0.0.0", () => {
  console.log("Abyssfall dev server (no cache)");
  console.log(`  local   http://localhost:${port}/`);
  for (const address of lanAddresses()) console.log(`  device  http://${address}:${port}/`);
  console.log("Open a device URL on the Steam Deck (same Wi-Fi), then reload after each edit.");
});
