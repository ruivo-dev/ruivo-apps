// Concatenate dev/rig-src/*.js into js/rig.js (self-contained ES module).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const srcDir = path.join(here, 'rig-src');
const files = fs.readdirSync(srcDir).filter(f => f.endsWith('.js')).sort();
let out = '';
for (const f of files) out += `\n// ---- ${f} ----\n` + fs.readFileSync(path.join(srcDir, f), 'utf8') + '\n';
fs.writeFileSync(path.join(here, '..', 'js', 'rig.js'), out);
console.log('built js/rig.js', out.length, 'bytes from', files.join(', '));
