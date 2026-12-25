import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  READING_TTL_MIN,
  itemFromBody,
  readNow,
  sameProfile,
  readingRequest,
  profileFromInfo,
  type ReadingTarget,
  type ReadingDeps,
  type StoredReading,
} from "./reading";
import { healthCredits, parseProfile } from "./health";

const WEEK = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];

function hours(days: readonly string[]) {
  return Object.fromEntries(WEEK.map((d) => [d, days.includes(d) ? [{ open: { hour: 8, minute: 0 }, close: { hour: 18, minute: 0 } }] : null]));
}

function body(item: Record<string, unknown> = {}) {
  return {
    status_code: 20000,
    cost: 0.0054,
    tasks: [
      {
        status_code: 20000,
        result: [
          {
            items: [
              {
                type: "google_business_info",
                title: "Pet Shop Exemplo",
                description: "Banho, tosa e consulta veterinária para cães e gatos, com hora marcada.",
                category: "Pet store",
                additional_categories: ["Pet groomer", "Pet supply store"],
                place_id: "ChIJexemplo0001",
                cid: "1111111111111111111",
                phone: "+55 45 99999-0000",
                domain: "petshopexemplo.example",
                url: "https://www.google.com/maps?cid=1111111111111111111",
                address: "R. Exemplo, 123 - Centro, Foz do Iguaçu - PR",
                address_info: { address: "R. Exemplo, 123", city: "Foz do Iguaçu", zip: "85851-000", region: "Paraná", country_code: "BR" },
                main_image: "https://lh3.example/foto.jpg",
                total_photos: 12,
                is_claimed: true,
                rating: { rating_type: "Max5", value: 4.6, votes_count: 128 },
                attributes: { available_attributes: { service_options: ["offers_online_appointments"], accessibility: ["has_wheelchair_accessible_entrance", "offers_online_appointments"] }, unavailable_attributes: null },
                work_time: { work_hours: { timetable: hours(WEEK.slice(0, 6)) } },
                services: [{ title: "Banho" }, { title: "Tosa" }, { title: " " }, { category: "sem título" }],
                ...item,
              },
            ],
          },
        ],
      },
    ],
  };
}

const target: ReadingTarget = { id: "perfil1", name: "Pet Shop Exemplo", city: "Foz do Iguaçu", placeId: "ChIJexemplo0001", cid: null };

describe("from the DataForSEO body to the listing", () => {
  it("reads the my_business_info fields", () => {
    const read = parseProfile(profileFromInfo(body()));
    assert.equal(read.ok, true);
    if (!read.ok) return;
    const p = read.profile;
    assert.equal(p.name, "Pet Shop Exemplo");
    assert.equal(p.claimed, true);
    assert.equal(p.primaryCategory, "Pet store");
    assert.deepEqual(p.additionalCategories, ["Pet groomer", "Pet supply store"]);
    assert.equal(p.daysWithHours, 6);
    assert.equal(p.fullAddress, true);
    assert.equal(p.photoCount, 12);
    assert.equal(p.hasCover, true);
    assert.equal(p.googleRating, 4.6);
    assert.equal(p.reviewCount, 128);
    assert.equal(p.site, "petshopexemplo.example");
    assert.deepEqual(p.attributes, ["offers_online_appointments", "has_wheelchair_accessible_entrance"]);
    assert.deepEqual(p.services, ["Banho", "Tosa"]);
  });

  it("does not take the Maps link for a site", () => {
    const without = parseProfile(profileFromInfo(body({ domain: null, url: "https://www.google.com/maps?cid=1" })));
    assert.equal(without.ok && without.profile.site, null);
    const withSite = parseProfile(profileFromInfo(body({ domain: null, url: "https://petshopexemplo.example/" })));
    assert.equal(withSite.ok && withSite.profile.site, "https://petshopexemplo.example/");
  });

  it("a bare profile becomes missing everywhere, without breaking", () => {
    const bare = body({ description: null, phone: null, domain: null, url: null, main_image: null, total_photos: null, attributes: null, work_time: null, services: null, address: null, address_info: null, additional_categories: null, category: null, rating: null, is_claimed: false });
    const read = parseProfile(profileFromInfo(bare));
    assert.equal(read.ok, true);
    if (!read.ok) return;
    assert.equal(read.profile.daysWithHours, 0);
    assert.equal(read.profile.photoCount, 0);
    assert.equal(read.profile.googleRating, null);
    assert.equal(read.profile.fullAddress, false);
  });

  it("a missing is_claimed stays unknown", () => {
    const read = parseProfile(profileFromInfo(body({ is_claimed: null })));
    assert.equal(read.ok && read.profile.claimed, null);
  });

  it("no item, no title or no identifier returns null", () => {
    assert.equal(profileFromInfo(null), null);
    assert.equal(profileFromInfo({ tasks: [{ result: [{ items: [] }] }] }), null);
    assert.equal(profileFromInfo(body({ title: null })), null);
    assert.equal(profileFromInfo(body({ place_id: null, cid: null })), null);
    assert.equal(itemFromBody({ tasks: [] }), null);
  });
});

describe("request and identity", () => {
  it("asks by place id, then by cid, and only then by name with the city", () => {
    const so = (a: ReadingTarget) => (readingRequest(a).corpo as { keyword: string; location_name?: string }[])[0];
    assert.equal(so(target).keyword, "place_id:ChIJexemplo0001");
    assert.equal(so({ ...target, placeId: null, cid: "99" }).keyword, "cid:99");
    assert.deepEqual(so({ ...target, placeId: null }), { keyword: "Pet Shop Exemplo Foz do Iguaçu", language_code: "pt", location_code: 2840 });
    assert.deepEqual(so({ ...target, placeId: null, cid: "99" }), { keyword: "cid:99", language_code: "pt", location_code: 2840 });
    assert.equal(readingRequest(target).endpoint, "business_data/google/my_business_info/live");
  });

  it("rejects a result from another profile when the target has a place id", () => {
    assert.equal(sameProfile(target, body()), true);
    assert.equal(sameProfile(target, body({ place_id: "ChIJoutro" })), false);
    assert.equal(sameProfile({ ...target, placeId: null, cid: "1111111111111111111" }, body()), true);
    assert.equal(sameProfile({ ...target, placeId: null, cid: "2" }, body()), false);
    assert.equal(sameProfile({ ...target, placeId: null, cid: null }, body({ place_id: "qualquer" })), true);
  });
});

type State = { balance: number; storedItems: StoredReading[]; calls: number; movements: string[]; seenRequest: unknown };

function build(options: { balance?: number; response?: { ok: boolean; corpo: unknown }; credentials?: boolean; recent?: { score: number } | null; storeFailure?: boolean } = {}) {
  const state: State = { balance: options.balance ?? 10, storedItems: [], calls: 0, movements: [], seenRequest: null };
  const response = options.response ?? { ok: true, corpo: body() };
  const deps: ReadingDeps = {
    now: () => new Date("2026-12-02T17:30:00Z"),
    credentials: () => options.credentials ?? true,
    async call(request) {
      state.calls += 1;
      state.seenRequest = request;
      return { ...response, costMicroUsd: 5400, erro: response.ok ? null : "HTTP 500" };
    },
    async recente() {
      return options.recent ?? null;
    },
    async debit(_account, credits, reference) {
      if (state.balance < credits) return { ok: false, balance: state.balance };
      state.balance -= credits;
      state.movements.push(`gasto:${reference}:${credits}`);
      return { ok: true, charged: credits };
    },
    async refund(_account, credits, reference) {
      state.balance += credits;
      state.movements.push(`reembolso:${reference}:${credits}`);
    },
    async save(l) {
      if (options.storeFailure) throw new Error("banco");
      state.storedItems.push(l);
    },
  };
  return { state: state, deps };
}

const input = { accountId: "conta1", target, key: "chave-de-clique-0001" };

describe("read the profile now", () => {
  it("charges the table price, calls the API once and stores a point with what was read", async () => {
    const { state, deps } = build();
    const r = await readNow(input, deps);
    assert.deepEqual(r, { ok: true, score: state.storedItems[0]?.score, charged: healthCredits(), repeated: false });
    assert.equal(state.calls, 1);
    assert.equal(state.balance, 10 - healthCredits());
    assert.equal(state.storedItems.length, 1);
    const g = state.storedItems[0];
    assert.equal(g.reference, "saude:perfil1:chave-de-clique-0001");
    assert.equal(g.profile.name, "Pet Shop Exemplo");
    assert.equal(g.costMicroUsd, 5400);
    assert.equal(g.credits, healthCredits());
    assert.equal(g.readAt.toISOString(), "2026-12-02T17:30:00.000Z");
    assert.equal((state.seenRequest as { endpoint: string }).endpoint, "business_data/google/my_business_info/live");
  });

  it("neither charges nor calls the API when there is a recent reading or the same click", async () => {
    const { state, deps } = build({ recent: { score: 88 } });
    assert.deepEqual(await readNow(input, deps), { ok: true, score: 88, charged: 0, repeated: true });
    assert.equal(state.calls, 0);
    assert.equal(state.balance, 10);
    assert.equal(READING_TTL_MIN, 10);
  });

  it("insufficient balance: does not call the API and does not store", async () => {
    const { state, deps } = build({ balance: 1 });
    assert.deepEqual(await readNow(input, deps), { ok: false, codigo: "saldo", saldo: 1 });
    assert.equal(state.calls, 0);
    assert.equal(state.storedItems.length, 0);
  });

  it("without DataForSEO credentials: neither charges nor calls", async () => {
    const { state, deps } = build({ credentials: false });
    assert.deepEqual(await readNow(input, deps), { ok: false, codigo: "sem_acesso" });
    assert.equal(state.movements.length, 0);
    assert.equal(state.calls, 0);
  });

  it("API error: refunds the credit and stores no point", async () => {
    const { state, deps } = build({ response: { ok: false, corpo: null } });
    assert.deepEqual(await readNow(input, deps), { ok: false, codigo: "api" });
    assert.equal(state.balance, 10);
    assert.equal(state.storedItems.length, 0);
    assert.equal(state.movements.length, 2);
  });

  it("a failed task: refunds the credit and says the reading failed, not that the profile is missing", async () => {
    for (const [status, code] of [[50000, "api"], [40102, "nao_achou"]] as const) {
      const { state, deps } = build({ response: { ok: true, corpo: { status_code: 20000, tasks: [{ status_code: status, result: null }] } } });
      assert.deepEqual(await readNow(input, deps), { ok: false, codigo: code });
      assert.equal(state.balance, 10);
      assert.equal(state.storedItems.length, 0);
    }
  });

  it("a response without a profile, from another profile or incomplete: refunds the credit", async () => {
    for (const [response, code] of [
      [{ ok: true, corpo: { tasks: [{ result: [{ items: [] }] }] } }, "nao_achou"],
      [{ ok: true, corpo: body({ place_id: "ChIJoutro" }) }, "outro_perfil"],
      [{ ok: true, corpo: body({ title: null }) }, "invalido"],
    ] as const) {
      const { state, deps } = build({ response: response });
      assert.deepEqual(await readNow(input, deps), { ok: false, codigo: code });
      assert.equal(state.balance, 10, code);
      assert.equal(state.storedItems.length, 0, code);
    }
  });

  it("failing to store the point: refunds the credit instead of charging without delivering", async () => {
    const { state, deps } = build({ storeFailure: true });
    assert.deepEqual(await readNow(input, deps), { ok: false, codigo: "api" });
    assert.equal(state.balance, 10);
  });

  it("rejects an invalid click key before any charge", async () => {
    const { state, deps } = build();
    assert.deepEqual(await readNow({ ...input, key: "curta" }, deps), { ok: false, codigo: "invalido" });
    assert.deepEqual(await readNow({ ...input, key: "com espaço e </script>" }, deps), { ok: false, codigo: "invalido" });
    assert.equal(state.movements.length, 0);
  });
});
