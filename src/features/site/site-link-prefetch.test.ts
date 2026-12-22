import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import path from "node:path";
import { it } from "node:test";

const root = path.resolve(import.meta.dirname, "../../..");
const SITE_LINK = /<Link[^>]*href=(?:"(?:\/|\/(?:features|pricing|docs|blog|tools|privacy|terms)(?:\/[^"]*)?)"|\{localizedPath\("\/(?:pricing|privacy|terms)", locale\)\})[^>]*>/g;
const LANDING = ["src/features/site/landing.tsx", "src/features/site/home-open-source.tsx"];
const servedByTheSite = (file: string) => (file.startsWith("src/app/(site)/") && !file.startsWith("src/app/(site)/demo/")) || LANDING.includes(file);

it("an app screen never prefetches a page that the public site process serves", () => {
  const links = globSync("src/**/*.tsx", { cwd: root })
    .filter((file) => !servedByTheSite(file))
    .flatMap((file) => [...readFileSync(path.join(root, file), "utf8").matchAll(SITE_LINK)].map(([link]) => ({ file, link })));
  assert.ok(links.length > 0);
  assert.deepEqual(
    links.filter(({ link }) => !link.includes("prefetch={false}")),
    [],
  );
});
