// Recreates binary assets (images) from base64 text files in assets-b64/.
// Binary files are stored as UTF-8 .b64 text in git (mirroring their real
// path, e.g. assets-b64/public/logo.webp.b64 -> public/logo.webp) and
// restored here before every build. Safe to run repeatedly: existing files
// are overwritten with identical bytes.
import { readdirSync, readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const srcDir = join(root, "assets-b64");

if (!existsSync(srcDir)) {
  console.log("decode-assets: no assets-b64/ directory, nothing to do");
  process.exit(0);
}

function walk(dir) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else if (entry.name.endsWith(".b64")) out.push(full);
  }
  return out;
}

let count = 0;
for (const file of walk(srcDir)) {
  const rel = relative(srcDir, file).replace(/\.b64$/, "");
  const dest = join(root, rel);
  const b64 = readFileSync(file, "utf8").replace(/\s+/g, "");
  mkdirSync(dirname(dest), { recursive: true });
  writeFileSync(dest, Buffer.from(b64, "base64"));
  count++;
}
console.log(`decode-assets: restored ${count} binary asset(s)`);
