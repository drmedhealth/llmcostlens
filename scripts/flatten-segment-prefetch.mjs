#!/usr/bin/env node
/**
 * Post-build fix for the static export (runs automatically via `postbuild`).
 *
 * In this Next.js version, `output: "export"` writes per-segment prefetch
 * payloads as nested files (e.g. `analyze/__next.analyze/__PAGE__.txt`) while
 * the client router requests the flattened name
 * (`analyze/__next.analyze.__PAGE__.txt`). Static hosts then answer 404 and
 * every link prefetch logs an error (navigation still works by falling back to
 * the full payload). Copying each nested file to its flattened name makes
 * prefetching work on any static host without server rewrites.
 */
import { copyFileSync, existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

const OUT = "out";
let copied = 0;

function walkFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walkFiles(p) : [p];
  });
}

function visit(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (!statSync(p).isDirectory()) continue;
    if (name.startsWith("__next.")) {
      for (const file of walkFiles(p)) {
        const flat = join(dir, `${name}.${relative(p, file).split(sep).join(".")}`);
        // Overwrite stale aliases (e.g. a reused out/ dir); skip identical ones so reruns are no-ops.
        if (!existsSync(flat) || !readFileSync(flat).equals(readFileSync(file))) {
          copyFileSync(file, flat);
          copied++;
        }
      }
    } else if (name !== "_next") {
      visit(p);
    }
  }
}

if (!existsSync(OUT)) {
  console.error("flatten-segment-prefetch: no out/ directory (did the build run?)");
  process.exit(1);
}
visit(OUT);
console.warn(`flatten-segment-prefetch: ${copied} prefetch file(s) aliased`);
