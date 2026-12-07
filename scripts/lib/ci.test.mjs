import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

const read = (file) => readFileSync(join(process.cwd(), file), "utf8");

describe("refresh-data workflow hardening (S17)", () => {
  const wf = read(".github/workflows/refresh-data.yml");

  it("grants nothing by default and write access only to the final commit job", () => {
    expect(wf).toMatch(/^permissions: \{\}$/m);
    expect(wf.match(/contents: write/g)).toHaveLength(1);
    const commitJob = wf.slice(wf.indexOf("\n  commit:"));
    expect(commitJob).toContain("contents: write");
    expect(commitJob).not.toContain("npm ");
    expect(commitJob).not.toContain("node ");
  });

  it("never persists the checkout token and installs without install scripts", () => {
    expect(wf.match(/uses: actions\/checkout@v4/g)?.length).toBe(
      wf.match(/persist-credentials: false/g)?.length,
    );
    expect(wf).toContain("npm ci --ignore-scripts");
    expect(wf).not.toMatch(/run: npm ci\s*$/m);
  });

  it("interpolates no expressions into run scripts (values reach them through env)", () => {
    const lines = wf.split("\n");
    let inRun = false;
    let runIndent = 0;
    for (const line of lines) {
      const indent = line.length - line.trimStart().length;
      if (/^\s*(- )?run: /.test(line)) {
        expect(line).not.toContain("${{");
        inRun = /run: \|/.test(line);
        runIndent = indent;
        continue;
      }
      if (inRun && line.trim() !== "" && indent <= runIndent) inRun = false;
      if (inRun) expect(line).not.toContain("${{");
    }
  });

  it("validates rankings.json with the browser schema before committing", () => {
    expect(wf).toContain("src/lib/data/snapshot.test.ts");
  });
});

describe("render.yaml (S16)", () => {
  const render = read("render.yaml");
  it("serves the extension-less metadata images as PNG", () => {
    for (const path of ["/opengraph-image", "/apple-icon"])
      expect(render).toContain(
        `- path: ${path}\n        name: Content-Type\n        value: image/png`,
      );
  });
});
