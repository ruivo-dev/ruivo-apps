// Bundles each engine prototype with esbuild and records the shipped payload
// (raw / gzip / Brotli) in results/payload.json.
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { createRequire } from "node:module";

const here = path.dirname(new URL(import.meta.url).pathname);
const cache = path.resolve(here, process.env.ENGINE_CACHE || ".cache");
const vendor = path.join(here, "vendor");
fs.mkdirSync(vendor, { recursive: true });
fs.mkdirSync(path.join(here, "results"), { recursive: true });

const require = createRequire(path.join(cache, "node_modules/esbuild/package.json"));
const esbuild = require("esbuild");

const entries = [
  "three",
  "three-gltf",
  "babylon",
  "babylon-gltf",
  "playcanvas",
  "playcanvas-gltf",
];

await esbuild.build({
  entryPoints: entries.map((name) => path.join(here, "entries", `${name}.js`)),
  outdir: vendor,
  entryNames: "[name].bundle",
  bundle: true,
  minify: true,
  format: "esm",
  target: "es2020",
  nodePaths: [path.join(cache, "node_modules")],
  logLevel: "warning",
});

function sizeOf(file) {
  const buf = fs.readFileSync(file);
  return {
    file: path.relative(here, file),
    raw: buf.length,
    gzip: zlib.gzipSync(buf, { level: 9 }).length,
    brotli: zlib.brotliCompressSync(buf, {
      params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11 },
    }).length,
  };
}

const bundles = {};
for (const name of entries) {
  bundles[name] = sizeOf(path.join(vendor, `${name}.bundle.js`));
}

// Full (un-tree-shaken) engine builds for context.
const full = {};
const candidates = {
  "three (npm build/three.module.js)": path.join(cache, "node_modules/three/build/three.module.js"),
  "three core (npm build/three.core.js)": path.join(cache, "node_modules/three/build/three.core.js"),
  "playcanvas (full min mjs)": path.join(cache, "node_modules/playcanvas/build/playcanvas.min.mjs"),
};
for (const [label, file] of Object.entries(candidates)) {
  if (fs.existsSync(file)) full[label] = sizeOf(file);
}

const out = {
  generatedAt: new Date().toISOString(),
  note: "bundles = only the runtime the benchmark workload imports (esbuild --minify); full = complete engine build",
  bundles,
  full,
};
fs.writeFileSync(path.join(here, "results", "payload.json"), JSON.stringify(out, null, 2));

const kb = (n) => (n / 1024).toFixed(1);
console.log("payload (KiB)");
console.log("bundle".padEnd(28), "raw".padStart(9), "gzip".padStart(9), "brotli".padStart(9));
for (const [name, row] of Object.entries(bundles)) {
  console.log(name.padEnd(28), kb(row.raw).padStart(9), kb(row.gzip).padStart(9), kb(row.brotli).padStart(9));
}
console.log("\nfull engine builds (KiB)");
for (const [name, row] of Object.entries(full)) {
  console.log(name.padEnd(36), kb(row.raw).padStart(9), kb(row.gzip).padStart(9), kb(row.brotli).padStart(9));
}
