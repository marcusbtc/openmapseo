import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { createTranslator, type Messages } from "next-intl";

import { locationsCsv, locationsCsvHeader, filterLocations, readFilter, locationsLink, options, sortLocations, paginate, summarizeLocations, type LocationRow } from "./locations";

const base: LocationRow = {
  id: "x",
  nome: "X",
  cidade: null,
  categoria: null,
  grupo: null,
  principal: false,
  nota: null,
  avaliacoes: null,
  saude: null,
  prontos: null,
  total: null,
  lidaEm: null,
  estado: "sem_leitura",
  owners: [],
};
const L = (p: Partial<LocationRow>): LocationRow => ({ ...base, ...p });

const rows = [
  L({ id: "a", nome: "Padaria São João", cidade: "Curitiba", grupo: "Rede Pão", nota: 4.8, avaliacoes: 300, saude: 90, estado: "ok", lidaEm: new Date("2026-12-01") }),
  L({ id: "b", nome: "Oficina Norte", cidade: "Londrina", nota: 3.9, avaliacoes: 10, saude: 40, estado: "ruim", lidaEm: new Date("2026-12-10") }),
  L({ id: "c", nome: "Clínica Sul", cidade: "Curitiba", grupo: "Rede Pão", estado: "sem_leitura" }),
];

describe("locations panel", () => {
  it("reads the filter from the URL without trusting the values", () => {
    assert.deepEqual(readFilter({ q: " pao ", estado: "ok", ordem: "nota", pagina: "3" }), { q: "pao", estado: "ok", cidade: null, grupo: null, ordem: "nota", pagina: 3 });
    const junk = readFilter({ estado: "x", ordem: "y", pagina: "-2" });
    assert.equal(junk.estado, null);
    assert.equal(junk.ordem, "precisa");
    assert.equal(junk.pagina, 1);
  });

  it("filters by accent-insensitive search, state, city and group", () => {
    assert.deepEqual(filterLocations(rows, { q: "sao joao", estado: null, cidade: null, grupo: null }).map((l) => l.id), ["a"]);
    assert.deepEqual(filterLocations(rows, { q: "", estado: "ruim", cidade: null, grupo: null }).map((l) => l.id), ["b"]);
    assert.deepEqual(filterLocations(rows, { q: "", estado: null, cidade: "Curitiba", grupo: "Rede Pão" }).map((l) => l.id), ["a", "c"]);
  });

  it("sorts what needs attention first and empty last", () => {
    assert.deepEqual(sortLocations(rows, "precisa", "pt-BR").map((l) => l.id), ["b", "c", "a"]);
    assert.deepEqual(sortLocations(rows, "nota", "pt-BR").map((l) => l.id), ["a", "b", "c"]);
    assert.deepEqual(sortLocations(rows, "leitura", "pt-BR").map((l) => l.id), ["b", "a", "c"]);
    assert.deepEqual(sortLocations(rows, "nome", "pt-BR").map((l) => l.id), ["c", "b", "a"]);
  });

  it("summarizes only what was read", () => {
    const r = summarizeLocations(rows);
    assert.equal(r.total, 3);
    assert.deepEqual(r.byState, { sem_leitura: 1, ruim: 1, atencao: 0, ok: 1 });
    assert.equal(r.averageHealth, 65);
    assert.equal(r.lidos, 2);
    assert.equal(r.averageRating, 4.8);
    assert.equal(r.avaliacoes, 310);
    assert.equal(summarizeLocations([]).averageHealth, null);
    assert.equal(summarizeLocations([]).averageRating, null);
  });

  it("builds options, pages and links", () => {
    assert.deepEqual(options(rows, "cidade", "pt-BR"), ["Curitiba", "Londrina"]);
    assert.deepEqual(options(rows, "grupo", "pt-BR"), ["Rede Pão"]);
    const p = paginate([1, 2, 3, 4, 5], 9, 2);
    assert.deepEqual(p, { items: [5], pagina: 3, paginas: 3 });
    const f = readFilter({ q: "pão", ordem: "nota", pagina: "2" });
    assert.equal(locationsLink(f, { estado: "ok" }), "/app/locations?q=p%C3%A3o&estado=ok&ordem=nota");
    assert.equal(locationsLink(f, { pagina: 3 }), "/app/locations?q=p%C3%A3o&ordem=nota&pagina=3");
    assert.equal(locationsLink(readFilter({}), {}), "/app/locations");
  });

  it("generates a spreadsheet-safe CSV", () => {
    const csv = locationsCsv([L({ nome: '=HYPERLINK("x")', cidade: "São Paulo, SP", owners: ["Ana", "Bia"] })], ["nome", "cidade"]);
    const [cab, row] = csv.trim().split("\n");
    assert.equal(cab, "nome,cidade");
    assert.ok(row.startsWith(`"'=HYPERLINK(""x"")","São Paulo, SP"`));
    assert.ok(row.endsWith("Ana; Bia"));
  });

  it("writes the last reading as an ISO date-time in the app time zone", () => {
    const csv = locationsCsv([L({ nome: "Fetal", lidaEm: new Date("2026-12-17T09:19:28.573Z") })], ["nome"]);
    const row = csv.trim().split("\n")[1] ?? "";
    assert.ok(row.includes(",2026-12-17T06:19:28-03:00,"), row);
    assert.ok(!row.includes("Z,"), row);
  });

  it("names the time zone of the last reading in the CSV header", () => {
    const en = JSON.parse(readFileSync(new URL("../../../messages/en.json", import.meta.url), "utf8")) as Messages;
    const t = createTranslator({ locale: "en", messages: en, namespace: "app.locais" }) as unknown as (key: string, values?: Record<string, string>) => string;
    const header = locationsCsvHeader(t);
    assert.equal(header.length, 10);
    assert.equal(header[8], "Last reading (ISO 8601, America/Sao_Paulo time)");
  });
});
