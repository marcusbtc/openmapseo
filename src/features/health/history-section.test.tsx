import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { createTranslator, type Messages } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";

registerHooks({
  resolve: (specifier, context, nextResolve) =>
    nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context),
});

const root = fileURLToPath(new URL("../../../", import.meta.url));
const directory = mkdtempSync(path.join(tmpdir(), "health-section-"));
process.env.DATABASE_URL = `file:${path.join(directory, "section.db")}`;
execFileSync(path.join(root, "node_modules/.bin/prisma"), ["db", "push"], { cwd: root, env: process.env, stdio: "ignore" });

const { db } = await import("@/platform/db/db");
const { rawSampleProfile } = await import("./health");
const { pastReadings } = await import("./history-section");

const messages = JSON.parse(readFileSync(new URL("../../../messages/en.json", import.meta.url), "utf8")) as Messages;
const t = createTranslator({ locale: "en", messages, namespace: "app.health" }) as unknown as Parameters<typeof pastReadings>[0]["t"];

describe("links of the past readings", () => {
  const ids = { account: "", mixed: "", plain: "", complete: "", newest: "", plainLatest: "" };
  const { services: _services, attributes: _attributes, ...older } = rawSampleProfile;

  before(async () => {
    ids.account = (await db.account.create({ data: { name: "Agency" } })).id;
    const add = (name: string) => db.googleProfile.create({ data: { accountId: ids.account, name, city: "Asunción", source: "busca" } });
    ids.mixed = (await add("Mixed")).id;
    ids.plain = (await add("Plain")).id;
    const save = (profileId: string, n: number, profile: unknown) =>
      db.healthReading.create({
        data: { accountId: ids.account, profileId, reference: `r-${profileId}-${n}`, score: 61, missing: 0, partial: 0, profileJson: JSON.stringify(profile), readAt: new Date(Date.UTC(2026, 0, 1 + n, 12)) },
      });
    ids.complete = (await save(ids.mixed, 1, rawSampleProfile)).id;
    ids.newest = (await save(ids.mixed, 2, older)).id;
    await save(ids.plain, 1, rawSampleProfile);
    ids.plainLatest = (await save(ids.plain, 2, { ...rawSampleProfile, photoCount: 9 })).id;
  });

  after(async () => {
    await db.$disconnect();
    rmSync(directory, { recursive: true, force: true });
  });

  const past = (profileId: string, query: Record<string, string> = {}) => pastReadings({ accountId: ids.account, profileId, query, t, locale: "en" });

  it("links the newest reading by its id when the health page shows an earlier one", async () => {
    const result = await past(ids.mixed);
    assert.equal(result.view.kind, "latest");
    const mixed = `/app/health?business=${ids.mixed}`;
    assert.equal(result.latestHref, `${mixed}&reading=${ids.newest}`);
    assert.deepEqual(
      result.points.map((p) => [p.key, p.href, p.current ?? false]),
      [
        [ids.complete, mixed, true],
        [ids.newest, `${mixed}&reading=${ids.newest}`, false],
      ],
    );
    const html = renderToStaticMarkup(<>{result.history}</>);
    assert.match(html, new RegExp(`<a class="health-history-date" href="/app/health\\?business=${ids.mixed}&amp;reading=${ids.newest}">[^<]*</a><span class="health-history-score">\\d+</span><span[^>]*>[^<]*</span><span class="oml-chip health-history-tag">Latest</span>`));
    assert.match(html, new RegExp(`<li aria-current="true"><a class="health-history-date" href="/app/health\\?business=${ids.mixed}">`));
    assert.equal(result.shown?.id, ids.complete);
  });

  it("opens the newest reading in an older shape when the address names it", async () => {
    const result = await past(ids.mixed, { reading: ids.newest });
    assert.ok(result.view.kind === "reading");
    assert.equal(result.view.reading.id, ids.newest);
    assert.deepEqual(result.view.reading.missing, ["servicos", "atributos"]);
    assert.equal(result.latestId, ids.newest);
  });

  it("keeps the health page as the link of the latest reading when it shows that reading", async () => {
    const result = await past(ids.plain);
    assert.equal(result.latestHref, `/app/health?business=${ids.plain}`);
    assert.equal(result.points.at(-1)?.href, `/app/health?business=${ids.plain}`);
    assert.deepEqual(await past(ids.plain, { reading: ids.plainLatest }).then((r) => r.view), { kind: "latest" });
    assert.equal(result.shown?.id, ids.plainLatest);
  });
});
