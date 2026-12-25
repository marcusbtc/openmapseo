import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { coordinatesFromMapsLink } from "./coordinates";

import { searchCompetitors, keyReference, type CompetitorsTarget, type CompetitorsDeps } from "./flow";
import {
  SAMPLE_READING,
  MAX_COMPETITORS,
  compare,
  readReadingJson,
  readingMap,
  segmentAverage,
  buildReading,
  comparableName,
  type CompetitorsReading,
  type MapsPlace,
} from "./model";

function place(i: number, extra: Partial<MapsPlace> = {}): MapsPlace {
  return {
    placeId: `p${i}`,
    nome: `Lugar ${i}`,
    endereco: null,
    nota: 4 + (i % 10) / 10,
    totalAvaliacoes: i * 10,
    site: i % 2 ? "https://x.invalid" : null,
    telefone: i % 3 ? "1" : null,
    linkMaps: null,
    categoria: "Barbearia",
    latitude: -23.55 + i / 1000,
    longitude: -46.63 + i / 1000,
    ...extra,
  };
}

const PROFILE = { nome: "Barbearia do Zé", placeId: "voce", linkMaps: null, nota: 4.2, totalAvaliacoes: 30, site: null };

describe("competitors: coordinates from the Maps link", () => {
  it("reads the place point before the screen center", () => {
    assert.deepEqual(coordinatesFromMapsLink("https://www.google.com/maps/place/X/@-23.5,-46.6,17z/data=!3m1!4b1!4m6!3m5!1s0x0!8m2!3d-23.5512!4d-46.6331"), {
      latitude: -23.5512,
      longitude: -46.6331,
    });
    assert.deepEqual(coordinatesFromMapsLink("https://www.google.com/maps/@-25.51,-54.58,15z"), { latitude: -25.51, longitude: -54.58 });
  });

  it("returns null without coordinates or with impossible coordinates", () => {
    assert.equal(coordinatesFromMapsLink(null), null);
    assert.equal(coordinatesFromMapsLink("https://maps.google.com/?cid=123"), null);
    assert.equal(coordinatesFromMapsLink("https://www.google.com/maps/@123.4,10,15z"), null);
  });
});

describe("competitors: building the reading", () => {
  it("finds you by placeId, keeps the rank and takes the first 10 that are not you", () => {
    const places = Array.from({ length: 15 }, (_, i) => place(i + 1));
    places.splice(3, 0, place(99, { placeId: "voce", nome: "Barbearia do Zé", nota: 4.5, totalAvaliacoes: 41, site: "https://ze.invalid" }));
    const l = buildReading({ perfil: PROFILE, termo: "Barbearia", cidade: "São Paulo", fonte: "google", places });
    assert.equal(l.you.rank, 4);
    assert.equal(l.you.rating, 4.5, "o Maps de agora vence o que o app guardou");
    assert.equal(l.you.reviewCount, 41);
    assert.equal(l.you.hasSite, true);
    assert.equal(l.competitors.length, MAX_COMPETITORS);
    assert.deepEqual(
      l.competitors.map((c) => c.rank),
      [1, 2, 3, 5, 6, 7, 8, 9, 10, 11],
    );
    assert.equal(l.searched, 16);
    assert.ok(readReadingJson(JSON.stringify(l)), "a leitura volta do banco igual");
  });

  it("finds you by name when the placeId does not match, without accents or punctuation", () => {
    assert.equal(comparableName("Barbearia do Zé – Centro!"), "barbearia do ze centro");
    const l = buildReading({
      perfil: { ...PROFILE, placeId: null },
      termo: "Barbearia",
      cidade: "São Paulo",
      fonte: "reach",
      places: [place(1), place(2, { nome: "BARBEARIA DO ZE" })],
    });
    assert.equal(l.you.rank, 2);
    assert.equal(l.competitors.length, 1);
  });

  it("outside the list: null rank, numbers and place from the stored profile", () => {
    const l = buildReading({
      perfil: { ...PROFILE, linkMaps: "https://www.google.com/maps/place/Z/data=!3d-23.56!4d-46.64" },
      termo: "Barbearia",
      cidade: "São Paulo",
      fonte: "google",
      places: [place(1), place(1), place(2)],
    });
    assert.equal(l.you.rank, null);
    assert.equal(l.you.rating, 4.2);
    assert.equal(l.you.latitude, -23.56);
    assert.equal(l.competitors.length, 2, "o mesmo lugar duas vezes conta uma");
  });
});

describe("competitors: segment average and comparison", () => {
  const base: CompetitorsReading = buildReading({
    perfil: PROFILE,
    termo: "Barbearia",
    cidade: "São Paulo",
    fonte: "google",
    places: [
      place(1, { nota: 4.0, totalAvaliacoes: 10, site: "s" }),
      place(2, { nota: 5.0, totalAvaliacoes: 20, site: null }),
      place(3, { nota: null, totalAvaliacoes: 1000, site: "s" }),
      place(4, { nota: 4.6, totalAvaliacoes: null, site: "s", telefone: null }),
    ],
  });

  it("ignores those without a rating, uses the median so one giant does not pull", () => {
    const m = segmentAverage(base.competitors);
    assert.equal(m.total, 4);
    assert.equal(m.nota, 4.5);
    assert.equal(m.avaliacoes, 343);
    assert.equal(m.medianReviews, 20);
    assert.equal(m.comSite, 3);
  });

  it("says whether you are above or below on each number", () => {
    const [rank, rating, reviews, site] = compare(base, segmentAverage(base.competitors));
    assert.deepEqual(rank, { chave: "posicao", posicao: null, buscados: 4, tom: "ruim" });
    assert.equal(rating.chave === "nota" && rating.difference, -0.3);
    assert.equal(rating.tom, "aviso");
    assert.equal(reviews.chave === "avaliacoes" && reviews.difference, 10);
    assert.equal(reviews.tom, "ok");
    assert.equal(site.tom, "ruim", "3 de 4 têm site e você não");
  });
});

describe("competitors: map", () => {
  it("puts one pin per competitor with a place and one for you", () => {
    const map = readingMap(SAMPLE_READING);
    assert.ok(map);
    assert.equal(map.pins.length, SAMPLE_READING.competitors.length + 1);
    assert.equal(map.pins.filter((p) => p.voce).length, 1);
    for (const p of map.pins) {
      assert.ok(p.left > 0 && p.left < 100, `${p.nome} dentro do mapa`);
      assert.ok(p.topo > 0 && p.topo < 100, `${p.nome} dentro do mapa`);
    }
    assert.equal(map.noPlace, 0);
  });

  it("leaves out those without a place or too far away, and disappears with no place", () => {
    const l = buildReading({
      perfil: PROFILE,
      termo: "Barbearia",
      cidade: "São Paulo",
      fonte: "reach",
      places: [place(1), place(2, { latitude: null, longitude: null }), place(3, { latitude: -3.1, longitude: -60 })],
    });
    const map = readingMap(l);
    assert.ok(map);
    assert.equal(map.pins.length, 1);
    assert.equal(map.noPlace, 2);
    const empty = buildReading({ perfil: PROFILE, termo: "B", cidade: "C", fonte: "reach", places: [place(1, { latitude: null, longitude: null })] });
    assert.equal(readingMap(empty), null);
  });
});

describe("competitors: search now", () => {
  const TARGET: CompetitorsTarget = { ...PROFILE, id: "perfil1", categoria: "Barbearia", cidade: "São Paulo" };

  function deps(options: { saldo?: number; fail?: boolean; places?: MapsPlace[]; saved?: CompetitorsReading } = {}) {
    const calls = { search: 0, debitar: [] as string[], gravar: 0 };
    let balance = options.saldo ?? 100;
    const lancadas = new Set<string>();
    const d: CompetitorsDeps = {
      preco: 15,
      async saldo() {
        return balance;
      },
      async saved() {
        return options.saved ?? null;
      },
      async search() {
        calls.search++;
        if (options.fail) throw new Error("fora do ar");
        return options.places ?? [place(1), place(2)];
      },
      async debitar(_account, reference) {
        calls.debitar.push(reference);
        if (lancadas.has(reference)) return { ok: true, charged: 0 };
        if (balance < 15) return { ok: false, saldo: balance };
        balance -= 15;
        lancadas.add(reference);
        return { ok: true, charged: 15 };
      },
      async refund(_account, credits) {
        balance += credits;
      },
      async gravar() {
        calls.gravar++;
      },
    };
    return { d, calls };
  }

  it("searches, charges once with the key as reference and stores", async () => {
    const { d, calls } = deps();
    const r = await searchCompetitors({ accountId: "a", alvo: TARGET, chave: "c1234567890" }, d);
    assert.equal(r.ok, true);
    assert.equal(r.ok && r.charged, 15);
    assert.deepEqual(calls.debitar, [keyReference("c1234567890")]);
    assert.equal(calls.gravar, 1);
  });

  it("searches Maps around the profile and stores the reading as DataForSEO", async () => {
    const { d } = deps();
    let seen: unknown = null;
    const search = d.search;
    d.search = async (query) => {
      seen = query;
      return search(query);
    };
    const target = { ...TARGET, linkMaps: "https://www.google.com/maps/@-25.51,-54.58,15z" };
    const r = await searchCompetitors({ accountId: "a", alvo: target, chave: "c1234567890" }, d);
    assert.deepEqual(seen, { accountId: "a", term: "Barbearia", city: "São Paulo", center: { latitude: -25.51, longitude: -54.58 } });
    assert.equal(r.ok && r.leitura.source, "dataforseo");
  });

  it("no balance: stops before searching", async () => {
    const { d, calls } = deps({ saldo: 3 });
    const r = await searchCompetitors({ accountId: "a", alvo: TARGET, chave: "c1234567890" }, d);
    assert.deepEqual(r, { ok: false, codigo: "saldo", saldo: 3, preco: 15 });
    assert.equal(calls.search, 0);
    assert.deepEqual(calls.debitar, []);
  });

  it("a search that fails or comes back empty does not charge", async () => {
    for (const options of [{ fail: true }, { places: [] }, { places: [place(1, { placeId: "voce" })] }]) {
      const { d, calls } = deps(options);
      const r = await searchCompetitors({ accountId: "a", alvo: TARGET, chave: "c1234567890" }, d);
      assert.equal(r.ok, false);
      assert.deepEqual(calls.debitar, []);
      assert.equal(calls.gravar, 0);
    }
  });

  it("the same key again returns the stored reading without searching", async () => {
    const { d, calls } = deps({ saved: SAMPLE_READING });
    const r = await searchCompetitors({ accountId: "a", alvo: TARGET, chave: "c1234567890" }, d);
    assert.equal(r.ok && r.repetida, true);
    assert.equal(calls.search, 0);
    assert.deepEqual(calls.debitar, []);
  });

  it("rejects an odd key, an account without a profile and a profile without category or city", async () => {
    const { d, calls } = deps();
    assert.deepEqual(await searchCompetitors({ accountId: "a", alvo: TARGET, chave: "x" }, d), { ok: false, codigo: "invalido" });
    assert.deepEqual(await searchCompetitors({ accountId: "a", alvo: null, chave: "c1234567890" }, d), { ok: false, codigo: "sem_perfil" });
    assert.deepEqual(await searchCompetitors({ accountId: "a", alvo: { ...TARGET, categoria: " " }, chave: "c1234567890" }, d), { ok: false, codigo: "sem_segmento" });
    assert.deepEqual(await searchCompetitors({ accountId: "a", alvo: { ...TARGET, cidade: null }, chave: "c1234567890" }, d), { ok: false, codigo: "sem_cidade" });
    assert.equal(calls.search, 0);
  });
});
