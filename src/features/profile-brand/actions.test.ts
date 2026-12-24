import assert from "node:assert/strict";
import { after, describe, it } from "node:test";

import sharp from "sharp";

import { removeTestDatabase } from "@/features/businesses/action-test/setup";

process.env.APP_URL = "https://app.example.test";
process.env.OAUTH_BASE_URL = "https://app.example.test";

const { db } = await import("@/platform/db/db");
const { refused, twoBusinesses } = await import("@/features/businesses/action-test/fixtures");
const { storeBrand } = await import("@/features/agency/brand");
const { clientBrand, reportBrand } = await import("@/features/reports/brand/brand");
const { REFERENCES_MAX } = await import("./model");
const { addReferenceAction, removeReferenceAction, saveProfileBrandAction } = await import("./actions");
const { listProfileBrands, readProfileBrand } = await import("./store");

const PNG = await sharp({ create: { width: 300, height: 300, channels: 3, background: "#c08040" } }).png().toBuffer();
const image = () => new File([new Uint8Array(PNG)], "image.png", { type: "image/png" });

function form(fields: Record<string, string | File>): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
}

async function addPhoto(profileId: string): Promise<string[]> {
  const added = await addReferenceAction(profileId, form({ photo: image() }));
  assert.ok(added.ok);
  return added.references;
}

const files = (prefix: string) => db.storedFile.count({ where: { path: { startsWith: prefix } } });

after(async () => {
  await db.$disconnect();
  removeTestDatabase();
});

describe("the brand of a business is saved on the business the page shows", () => {
  it("leaves the main business alone", async () => {
    const ids = await twoBusinesses();
    assert.ok((await saveProfileBrandAction(ids.second, form({ color: "#1F6E8C", accent: "", onReports: "on", logo: image() }))).ok);
    const brand = await readProfileBrand(ids.accountId, ids.second);
    assert.equal(brand?.color, "#1F6E8C");
    assert.match(brand?.logoUrl ?? "", /^\/api\/uploads\//);
    assert.equal(await readProfileBrand(ids.accountId, ids.main), null);
    const listed = await listProfileBrands(ids.accountId);
    assert.deepEqual(listed.filter((profile) => profile.brand).map((profile) => profile.id), [ids.second]);
  });

  it("refuses another account's business and a person who may not manage the account", async () => {
    const ids = await twoBusinesses();
    await assert.rejects(saveProfileBrandAction(ids.foreign, form({ color: "#112233" })), refused("clienteFora"));
    await assert.rejects(addReferenceAction(ids.foreign, form({ photo: image() })), refused("clienteFora"));
    await assert.rejects(removeReferenceAction(ids.foreign, "/api/uploads/x"), refused("clienteFora"));
    const member = await twoBusinesses("analista", "second");
    await assert.rejects(saveProfileBrandAction(member.second, form({ color: "#112233" })), refused("semPermissao"));
  });

  it("saving the style keeps the logo and colors, and a new logo deletes the old file", async () => {
    const ids = await twoBusinesses();
    await saveProfileBrandAction(ids.second, form({ color: "#1F6E8C", logo: image() }));
    const first = await readProfileBrand(ids.accountId, ids.second);
    await saveProfileBrandAction(ids.second, form({ imageStyle: "Natural light" }));
    assert.deepEqual(await readProfileBrand(ids.accountId, ids.second), { ...first, imageStyle: "Natural light" });
    const before = await files("marca/");
    await saveProfileBrandAction(ids.second, form({ logo: image() }));
    assert.equal(await files("marca/"), before);
    await saveProfileBrandAction(ids.second, form({ removeLogo: "on" }));
    assert.equal(await files("marca/"), before - 1);
    assert.equal((await saveProfileBrandAction(ids.second, form({ color: "blue" }))).ok, false);
  });

  it("keeps a logo that a report already sent still shows", async () => {
    const ids = await twoBusinesses();
    await saveProfileBrandAction(ids.second, form({ logo: image(), onReports: "on" }));
    const brandJson = JSON.stringify(await reportBrand(ids.accountId, ids.second));
    await db.clientReport.create({ data: { accountId: ids.accountId, profileId: ids.second, period: "2026-11", token: "report-token-logo-abcdefghijk", dataJson: "{}", brandJson } });
    const path = (await readProfileBrand(ids.accountId, ids.second))!.logoUrl!.replace("/api/uploads/", "");
    await saveProfileBrandAction(ids.second, form({ logo: image() }));
    assert.equal(await db.storedFile.count({ where: { path } }), 1);
  });
});

describe("reference photos", () => {
  it("stop at the limit, also when they arrive together, and leave no stray file", async () => {
    const ids = await twoBusinesses();
    const before = await files("profile-brand/");
    const results = await Promise.all(Array.from({ length: REFERENCES_MAX + 1 }, () => addReferenceAction(ids.second, form({ photo: image() }))));
    const kept = (await readProfileBrand(ids.accountId, ids.second))?.references ?? [];
    assert.equal(results.filter((result) => result.ok).length, kept.length);
    assert.ok(kept.length <= REFERENCES_MAX);
    assert.equal(await files("profile-brand/"), before + kept.length);
  });

  it("removes only a photo of this business", async () => {
    const ids = await twoBusinesses();
    const [mine] = await addPhoto(ids.main);
    const [other] = await addPhoto(ids.second);
    const before = await files("profile-brand/");
    await removeReferenceAction(ids.second, mine!);
    assert.equal(await files("profile-brand/"), before);
    assert.deepEqual(await removeReferenceAction(ids.second, other!), { ok: true, references: [] });
    assert.equal(await files("profile-brand/"), before - 1);
  });

  it("refuses a file that is not an image", async () => {
    const ids = await twoBusinesses();
    assert.equal((await addReferenceAction(ids.second, form({ photo: new File(["text"], "a.png", { type: "image/png" }) }))).ok, false);
  });
});

describe("the monthly report of a business", () => {
  it("takes the client's logo and color when asked, and keeps the agency's name and footer", async () => {
    const ids = await twoBusinesses();
    await storeBrand(ids.accountId, { nome: "Pin Agency", logoUrl: "https://cdn.example.test/pin.png", cor: "#7A1FA2", site: null, email: "hi@pin.test", telefone: null, rodape: null, ocultarOpenMap: true });
    const agency = await reportBrand(ids.accountId);
    await saveProfileBrandAction(ids.second, form({ color: "#1F6E8C", logo: image(), onReports: "off" }));
    assert.deepEqual(await reportBrand(ids.accountId, ids.second), agency);
    await saveProfileBrandAction(ids.second, form({ onReports: "on" }));
    const { name } = await db.googleProfile.findUniqueOrThrow({ where: { id: ids.second } });
    const brand = await reportBrand(ids.accountId, ids.second);
    assert.deepEqual([brand.name, brand.color, brand.footer, brand.logoName], ["Pin Agency", "#1F6E8C", "hi@pin.test", name]);
    assert.match(brand.logoUrl ?? "", /^https:\/\/app\.example\.test\/api\/uploads\//);
    assert.deepEqual(await clientBrand(ids.accountId, agency, ids.second), { ...brand, showProduct: false });
    assert.deepEqual(await reportBrand(ids.accountId, ids.main), agency);
  });
});
