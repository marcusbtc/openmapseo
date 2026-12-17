import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

describe("redirect origin", () => {
  it("never builds a redirect from the address the server was reached on", () => {
    const offenders = sourceFiles("src").flatMap((file) =>
      readFileSync(file, "utf8")
        .split("\n")
        .map((line, index) => ({ line, at: `${file}:${index + 1}` }))
        .filter(({ line }) => /redirect\(/.test(line) && /new URL\([^)]*,\s*(request|req)\.url\)/.test(line))
        .map(({ at }) => at),
    );
    assert.deepEqual(
      offenders,
      [],
      `Behind the proxy request.url is the container address (for example http://0.0.0.0:3080), so a redirect built from it sends people there. Use \`\${await publicUrl(request)}\${path}\` from @/platform/config instead: ${offenders.join(", ")}`,
    );
  });
});
