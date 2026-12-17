import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { keepExactCenter, profileCenter, storedPosition, type AddressAnswer, type CenterDeps, type PositionProfile, type ProfilePosition } from "./center";

const PROFILE: PositionProfile = { id: "p1", accountId: "a1", address: "Rua 3A 211, Setor Aeroporto, Goiânia, GO", city: "Goiânia", latitude: null, longitude: null, positionSource: null };

function world(input: { reading?: { latitude: number; longitude: number } | null; address?: AddressAnswer; city?: { latitude: number; longitude: number } | null } = {}) {
  const asked: string[] = [];
  const saved = new Map<string, ProfilePosition>();
  const deps: CenterDeps = {
    async readingCenter() {
      asked.push("reading");
      return input.reading ?? null;
    },
    async addressLookup(address) {
      asked.push(`address:${address}`);
      return input.address ?? { status: "empty" };
    },
    async cityCenter(city) {
      asked.push(`city:${city}`);
      return input.city ?? null;
    },
    async save(profileId, position) {
      saved.set(profileId, position);
    },
  };
  const stored = (profile: PositionProfile): PositionProfile => {
    const position = saved.get(profile.id);
    return position ? { ...profile, latitude: position.latitude, longitude: position.longitude, positionSource: position.source } : profile;
  };
  return { deps, asked, saved, stored };
}

describe("grid centre of a profile", () => {
  it("uses the position stored on the profile and asks nobody", async () => {
    const w = world({ reading: { latitude: 1, longitude: 1 }, address: { status: "found", center: { latitude: 2, longitude: 2 } } });
    const position = await profileCenter({ ...PROFILE, latitude: -16.67, longitude: -49.27, positionSource: "address" }, w.deps);
    assert.deepEqual(position, { latitude: -16.67, longitude: -49.27, source: "address" });
    assert.deepEqual(w.asked, []);
    assert.equal(w.saved.size, 0);
  });

  it("takes the centre of the latest reading as exact before any geocoding, and stores it", async () => {
    const w = world({ reading: { latitude: -23.55, longitude: -46.66 }, address: { status: "found", center: { latitude: 2, longitude: 2 } } });
    assert.deepEqual(await profileCenter(PROFILE, w.deps), { latitude: -23.55, longitude: -46.66, source: "exact" });
    assert.deepEqual(w.asked, ["reading"]);
    assert.deepEqual(w.saved.get("p1"), { latitude: -23.55, longitude: -46.66, source: "exact" });
  });

  it("geocodes the address when there is no reading, stores it, and does not look it up again", async () => {
    const w = world({ address: { status: "found", center: { latitude: -16.677, longitude: -49.275 } }, city: { latitude: 9, longitude: 9 } });
    const first = await profileCenter(PROFILE, w.deps);
    assert.deepEqual(first, { latitude: -16.677, longitude: -49.275, source: "address" });
    assert.deepEqual(w.asked, ["reading", `address:${PROFILE.address}`]);
    const again = await profileCenter(w.stored(PROFILE), w.deps);
    assert.deepEqual(again, first);
    assert.equal(w.asked.length, 2);
  });

  it("falls back to the city centre when the address gives nothing, and stores it as city", async () => {
    const w = world({ address: { status: "empty" }, city: { latitude: -16.68, longitude: -49.25 } });
    assert.deepEqual(await profileCenter(PROFILE, w.deps), { latitude: -16.68, longitude: -49.25, source: "city" });
    assert.deepEqual(w.asked, ["reading", `address:${PROFILE.address}`, "city:Goiânia"]);
    assert.equal(w.saved.get("p1")?.source, "city");
  });

  it("goes straight to the city when the profile has no address", async () => {
    const w = world({ city: { latitude: -25.43, longitude: -49.27 } });
    assert.deepEqual(await profileCenter({ ...PROFILE, address: "  ", city: "Curitiba" }, w.deps), { latitude: -25.43, longitude: -49.27, source: "city" });
    assert.deepEqual(w.asked, ["reading", "city:Curitiba"]);
  });

  it("shows the city but does not store it when the address lookup failed, so the address is tried again", async () => {
    const w = world({ address: { status: "failed" }, city: { latitude: -16.68, longitude: -49.25 } });
    assert.equal((await profileCenter(PROFILE, w.deps))?.source, "city");
    assert.equal(w.saved.size, 0);
  });

  it("gives nothing, and stores nothing, when no step finds a position", async () => {
    const w = world();
    assert.equal(await profileCenter(PROFILE, w.deps), null);
    assert.equal(await profileCenter({ ...PROFILE, address: null, city: null }, w.deps), null);
    assert.equal(w.saved.size, 0);
  });

  it("still answers when a lookup or the save throws", async () => {
    const w = world({ city: { latitude: -16.68, longitude: -49.25 } });
    const deps: CenterDeps = {
      ...w.deps,
      readingCenter: async () => {
        throw new Error("db");
      },
      addressLookup: async () => {
        throw new Error("net");
      },
      save: async () => {
        throw new Error("db");
      },
    };
    assert.equal((await profileCenter(PROFILE, deps))?.source, "city");
  });

  it("ignores a stored position with an unknown source or impossible coordinates", () => {
    assert.equal(storedPosition({ latitude: 1, longitude: 1, positionSource: "guess" }), null);
    assert.equal(storedPosition({ latitude: 120, longitude: 1, positionSource: "exact" }), null);
    assert.equal(storedPosition({ latitude: null, longitude: 1, positionSource: "exact" }), null);
  });

  it("the exact centre of a reading replaces an approximate position", async () => {
    const w = world({ address: { status: "found", center: { latitude: -16.677, longitude: -49.275 } } });
    await profileCenter(PROFILE, w.deps);
    assert.equal(w.saved.get("p1")?.source, "address");
    await keepExactCenter("p1", { latitude: -16.6741, longitude: -49.2702 }, w.deps);
    assert.deepEqual(w.saved.get("p1"), { latitude: -16.6741, longitude: -49.2702, source: "exact" });
    assert.deepEqual(await profileCenter(w.stored(PROFILE), w.deps), { latitude: -16.6741, longitude: -49.2702, source: "exact" });
  });

  it("has no way to reach the paid profile lookup", () => {
    const source = readFileSync(new URL("./center.ts", import.meta.url), "utf8");
    const imports = [...source.matchAll(/from "([^"]+)"/g)].map((match) => match[1]);
    assert.deepEqual(imports, ["./model"]);
    const store = readFileSync(new URL("./store.ts", import.meta.url), "utf8");
    const preview = store.slice(store.indexOf("const centerDeps"), store.indexOf("function storeDeps"));
    assert.match(preview, /export async function previewPlace/);
    assert.doesNotMatch(preview, /callDataForSeo|readingRequest|chamar|spendCredits|runGrid/);
  });
});
