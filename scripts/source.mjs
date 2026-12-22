import { zipSync } from "fflate";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
const entries = {};
function include(path) {
  const stat = statSync(path);
  if (stat.isDirectory()) {
    for (const name of readdirSync(path).sort()) if (!name.startsWith(".")) include(join(path, name));
  } else {
    entries["kontur-p01/" + path.replaceAll("\\", "/")] = [
      readFileSync(path),
      { mtime: new Date(2026, 11, 21, 0, 0) },
    ];
  }
}
for (const path of [
  "src",
  "samples",
  "tests",
  "scripts",
  "README.md",
  "MOSCOW.md",
  "LICENSE",
  "NOTICE.txt",
  "Dockerfile",
  ".gitignore",
  ".dockerignore",
  "next.config.ts",
  "package.json",
  "package-lock.json",
  "tsconfig.json",
])
  include(path);
export default zipSync(entries, { level: 7 });
