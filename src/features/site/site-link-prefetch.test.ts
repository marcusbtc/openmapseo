import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import path from "node:path";
import { it } from "node:test";

const root = path.resolve(import.meta.dirname, "../../..");
const LINK = /<Link\s[^>]*>/g;
const FIXED_HREF = /href=(?:"(?:\/|\/(?:features|pricing|docs|blog|tools|privacy|terms)(?:\/[^"]*)?)"|\{localizedPath\("\/(?:pricing|privacy|terms)", locale\)\}|\{[^}]*docsHref\()/;
const SITE_VARIABLE = /const (\w+) = (?:docsHref|sitePath)\("(?!\/demo")[^"]*"\)/g;
const LANDING = ["src/features/site/landing.tsx", "src/features/site/home-open-source.tsx"];
const servedByTheSite = (file: string) => (file.startsWith("src/app/(site)/") && !file.startsWith("src/app/(site)/demo/")) || LANDING.includes(file);

function siteLinks(source: string): string[] {
  const variables = [...source.matchAll(SITE_VARIABLE)].map(([, name]) => name);
  const variableHref = variables.length ? new RegExp(`href=\\{[^}]*\\b(?:${variables.join("|")})\\b`) : null;
  return [...source.matchAll(LINK)].map(([link]) => link).filter((link) => FIXED_HREF.test(link) || variableHref?.test(link));
}

it("finds links to the public site however the address is built", () => {
  const source = `const terms = sitePath("/terms"); const demo = sitePath("/demo");
    <Link href={terms}>a</Link><Link href={localizedPath(terms, locale)}>b</Link><Link href={docsHref("/docs/automation")}>c</Link>
    <Link href="/pricing">d</Link><Link href={demo}>e</Link><Link href="/app">f</Link>`;
  assert.equal(siteLinks(source).length, 4);
});

it("an app screen never prefetches a page that the public site process serves", () => {
  const links = globSync("src/**/*.tsx", { cwd: root })
    .filter((file) => !servedByTheSite(file))
    .flatMap((file) => siteLinks(readFileSync(path.join(root, file), "utf8")).map((link) => ({ file, link })));
  assert.ok(links.length > 0);
  assert.deepEqual(
    links.filter(({ link }) => !link.includes("prefetch={false}")),
    [],
  );
});
