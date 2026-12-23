import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { listingBody, mergeServices, readEdit, readListing, googlePeriod, serviceChanges } from "./listing";
import { listingClient, INFO, READ_LISTING, prepareEdit, saveConfirmed, type ListingClient, type SavedListing } from "./listing-api";

const LOCAL = "accounts/111/locations/222";
const TOKEN = "ya29.token-de-teste-nao-real";
const SECRET = "segredo-de-teste";

const LOCATION = {
  name: "locations/222",
  title: "Pet Shop Exemplo",
  profile: { description: "Banho e tosa em Asunción." },
  regularHours: {
    periods: [
      { openDay: "MONDAY", openTime: { hours: 8 }, closeDay: "MONDAY", closeTime: { hours: 12 } },
      { openDay: "MONDAY", openTime: { hours: 14 }, closeDay: "MONDAY", closeTime: { hours: 18, minutes: 30 } },
      { openDay: "FRIDAY", openTime: { hours: 18 }, closeDay: "SATURDAY", closeTime: { hours: 2 } },
      { openDay: "SUNDAY", openTime: {}, closeDay: "MONDAY", closeTime: {} },
    ],
  },
  serviceItems: [
    { structuredServiceItem: { serviceTypeId: "job_type_id:dog_grooming" } },
    {
      price: { currencyCode: "PYG", units: "120000" },
      freeFormServiceItem: { category: "categories/gcid:pet_groomer", label: { displayName: "Banho", description: "Para todos os portes", languageCode: "pt-BR" } },
    },
    { freeFormServiceItem: { category: "categories/gcid:pet_groomer", label: { displayName: "Tosa" } } },
  ],
  categories: { primaryCategory: { name: "categories/gcid:pet_groomer", displayName: "Pet groomer" } },
  metadata: { canModifyServiceList: true, mapsUri: "https://maps.google.com/?cid=1" },
};

describe("lerFicha", () => {
  it("reads description, hours (with day rollover and 24 h) and only the free-text services", () => {
    const f = readListing(LOCATION);
    assert.equal(f.titulo, "Pet Shop Exemplo");
    assert.equal(f.descricao, "Banho e tosa em Asunción.");
    assert.deepEqual(f.horario, [
      { dia: "MONDAY", abre: "08:00", fecha: "12:00" },
      { dia: "MONDAY", abre: "14:00", fecha: "18:30" },
      { dia: "FRIDAY", abre: "18:00", fecha: "02:00" },
      { dia: "SUNDAY", abre: "00:00", fecha: "24:00" },
    ]);
    assert.deepEqual(f.servicos, [
      { nome: "Banho", descricao: "Para todos os portes", preco: { moeda: "PYG", valor: 120000 } },
      { nome: "Tosa", descricao: "" },
    ]);
    assert.equal(f.estruturados, 1);
    assert.equal(f.categoria, "categories/gcid:pet_groomer");
    assert.equal(f.canServices, true);
  });

  it("an empty profile does not break", () => {
    const f = readListing({});
    assert.deepEqual([f.descricao, f.horario, f.servicos, f.categoria], ["", [], [], null]);
  });
});

describe("lerEdicao", () => {
  it("accepts only the parts sent and sorts the hours", () => {
    const r = readEdit({ horario: [{ dia: "TUESDAY", abre: "09:00", fecha: "17:00" }, { dia: "MONDAY", abre: "09:00", fecha: "17:00" }] });
    assert.ok(r.ok);
    assert.deepEqual(Object.keys(r.edit), ["horario"]);
    assert.equal(r.edit.horario?.[0].dia, "MONDAY");
  });

  it("rejects what Google would reject", () => {
    const error = (e: unknown) => {
      const r = readEdit(e);
      return r.ok ? null : r.erro;
    };
    assert.equal(error({}), "nada");
    assert.equal(error({ descricao: "a".repeat(751) }), "descricao_longa");
    assert.equal(error({ horario: [{ dia: "MONDAY", abre: "9:00", fecha: "17:00" }] }), "horario_invalido");
    assert.equal(error({ horario: [{ dia: "FUNDAY", abre: "09:00", fecha: "17:00" }] }), "horario_invalido");
    assert.equal(error({ horario: [{ dia: "MONDAY", abre: "09:00", fecha: "09:00" }] }), "horario_invalido");
    assert.equal(
      error({ horario: [{ dia: "MONDAY", abre: "08:00", fecha: "12:00" }, { dia: "MONDAY", abre: "11:00", fecha: "18:00" }] }),
      "horario_sobreposto",
    );
    assert.equal(error({ servicos: [{ nome: " " }] }), "servico_vazio");
    assert.equal(error({ servicos: [{ nome: "Banho" }, { nome: "banho " }] }), "servico_repetido");
    assert.equal(error({ servicos: [{ nome: "Banho", descricao: "x".repeat(301) }] }), "servico_descricao_longa");
  });

  it("accepts open 24 hours and the midnight rollover", () => {
    const r = readEdit({ horario: [{ dia: "FRIDAY", abre: "18:00", fecha: "02:00" }, { dia: "SUNDAY", abre: "00:00", fecha: "24:00" }] });
    assert.ok(r.ok);
  });
});

describe("periodoGoogle", () => {
  it("rolls the day when closing after midnight and uses 24:00 for the whole day", () => {
    assert.deepEqual(googlePeriod({ dia: "SUNDAY", abre: "18:00", fecha: "02:00" }), {
      openDay: "SUNDAY",
      openTime: { hours: 18 },
      closeDay: "MONDAY",
      closeTime: { hours: 2 },
    });
    assert.deepEqual(googlePeriod({ dia: "MONDAY", abre: "00:00", fecha: "24:00" }), { openDay: "MONDAY", openTime: {}, closeDay: "MONDAY", closeTime: { hours: 24 } });
  });
});

describe("corpoFicha", () => {
  it("only sends what changed", () => {
    const r = listingBody(LOCATION, { descricao: "Banho e tosa em Asunción.", horario: readListing(LOCATION).horario }, "pt-BR");
    assert.ok(r.ok);
    assert.deepEqual(r.mascara, []);
  });

  it("a new description goes in profile.description", () => {
    const r = listingBody(LOCATION, { descricao: "Nova" }, "pt-BR");
    assert.ok(r.ok);
    assert.deepEqual(r.mascara, ["profile.description"]);
    assert.deepEqual(r.corpo, { profile: { description: "Nova" } });
  });

  it("empty hours erase (in the mask, out of the body)", () => {
    const r = listingBody(LOCATION, { horario: [] }, "pt-BR");
    assert.ok(r.ok);
    assert.deepEqual(r.mascara, ["regularHours"]);
    assert.equal("regularHours" in r.corpo, false);
  });

  it("services: keeps the structured ones and the price, swaps the description and creates the new one in the primary category", () => {
    const r = listingBody(LOCATION, { servicos: [{ nome: "banho", descricao: "" }, { nome: "Hotel para gatos", descricao: "Diária" }] }, "pt-BR");
    assert.ok(r.ok);
    assert.deepEqual(r.mascara, ["serviceItems"]);
    assert.deepEqual(r.corpo.serviceItems, [
      { structuredServiceItem: { serviceTypeId: "job_type_id:dog_grooming" } },
      { price: { currencyCode: "PYG", units: "120000" }, freeFormServiceItem: { category: "categories/gcid:pet_groomer", label: { displayName: "banho", languageCode: "pt-BR" } } },
      { freeFormServiceItem: { category: "categories/gcid:pet_groomer", label: { displayName: "Hotel para gatos", description: "Diária", languageCode: "pt-BR" } } },
    ]);
  });

  it("does not allow changing services when Google locks the list or the category is missing", () => {
    const locked = listingBody({ ...LOCATION, metadata: { canModifyServiceList: false } }, { servicos: [] }, "pt-BR");
    assert.deepEqual(locked, { ok: false, erro: "servicos_bloqueados" });
    const withoutCategory = listingBody({ ...LOCATION, categories: {} }, { servicos: [{ nome: "Novo", descricao: "" }] }, "pt-BR");
    assert.deepEqual(withoutCategory, { ok: false, erro: "sem_categoria" });
  });
});

describe("juntarServicos", () => {
  it("keeps Google's and adds only what is missing, cut at Google's limits", () => {
    const r = mergeServices([{ nome: "Banho", descricao: "a" }], [
      { name: "BANHO", description: "outra" },
      { name: "Entrega", description: "x".repeat(400) },
    ]);
    assert.deepEqual(r.novos.map((s) => s.nome), ["Entrega"]);
    assert.equal(r.novos[0].descricao.length, 300);
    assert.deepEqual(r.servicos.map((s) => s.nome), ["Banho", "Entrega"]);
  });
});

type Request = { metodo: string; url: string; corpo: unknown; auth: string | null };

function fakeGoogleClient(routes: Record<string, Array<{ status?: number; corpo: unknown }>>) {
  const requests: Request[] = [];
  const f = async (url: string, init: RequestInit) => {
    const metodo = init.method ?? "GET";
    const headers = init.headers as Record<string, string>;
    requests.push({ metodo, url, corpo: init.body ? JSON.parse(String(init.body)) : null, auth: headers.Authorization ?? null });
    const queue = routes[`${metodo} ${url}`];
    const r = queue?.length ? (queue.length > 1 ? queue.shift() : queue[0]) : undefined;
    if (!r) throw new Error(`rota não esperada: ${metodo} ${url}`);
    return new Response(JSON.stringify(r.corpo), { status: r.status ?? 200 });
  };
  return { f, requests };
}

const READ = `GET ${INFO}/locations/222?readMask=${READ_LISTING}`;

describe("clienteFicha", () => {
  it("reads with the owner's token and the location's v1 name", async () => {
    const g = fakeGoogleClient({ [READ]: [{ corpo: LOCATION }] });
    const f = await listingClient({ token: TOKEN, local: LOCAL, fetch: g.f }).ler();
    assert.equal(f.titulo, "Pet Shop Exemplo");
    assert.equal(g.requests[0].auth, `Bearer ${TOKEN}`);
  });

  it("PATCH with an updateMask of only what changed and rereads the listing", async () => {
    const after = { ...LOCATION, profile: { description: "Nova" } };
    const g = fakeGoogleClient({
      [READ]: [{ corpo: LOCATION }, { corpo: after }],
      [`PATCH ${INFO}/locations/222?updateMask=profile.description`]: [{ corpo: { profile: { description: "Nova" } } }],
    });
    const f = await listingClient({ token: TOKEN, local: LOCAL, fetch: g.f }).save({ descricao: "Nova" });
    assert.equal(f.ficha.descricao, "Nova");
    assert.deepEqual(f.mascara, ["profile.description"]);
    assert.deepEqual(g.requests.map((p) => p.metodo), ["GET", "PATCH", "GET"]);
    assert.deepEqual(g.requests[1].corpo, { profile: { description: "Nova" } });
  });

  it("nothing changed does not call PATCH", async () => {
    const g = fakeGoogleClient({ [READ]: [{ corpo: LOCATION }] });
    await assert.rejects(listingClient({ token: TOKEN, local: LOCAL, fetch: g.f }).save({ descricao: "Banho e tosa em Asunción." }), { message: "nada_mudou" });
    assert.equal(g.requests.length, 1);
  });

  it("Google errors become codes without the token", async () => {
    const g = fakeGoogleClient({ [READ]: [{ status: 403, corpo: { error: { message: "SERVICE_DISABLED" } } }] });
    await assert.rejects(listingClient({ token: TOKEN, local: LOCAL, fetch: g.f }).ler(), (e: Error) => e.message === "api_desligada" && !e.message.includes(TOKEN));
  });
});

describe("salvarConfirmado", () => {
  const useFake = (calls: string[]) => async (fn: (c: ListingClient) => Promise<SavedListing>) =>
    fn({
      ler: async () => readListing(LOCATION),
      save: async () => {
        calls.push("salvar");
        return { ficha: readListing(LOCATION), raw: LOCATION, mascara: ["profile.description"] };
      },
    });

  it("without confirmation or with the edit swapped after the preview, Google is not even called", async () => {
    const calls: string[] = [];
    const target = { profileId: "business-1", location: LOCAL };
    const preview = prepareEdit(SECRET, "conta-1", target, { descricao: "Nova" });
    assert.ok(preview.ok);
    const base = { segredo: SECRET, accountId: "conta-1", target, use: useFake(calls) };
    assert.deepEqual(await saveConfirmed({ ...base, input: preview.edit, assinatura: preview.assinatura, confirmed: false }), { ok: false, erro: "confirmar" });
    assert.deepEqual(await saveConfirmed({ ...base, input: { descricao: "Outra" }, assinatura: preview.assinatura, confirmed: true }), { ok: false, erro: "confirmar" });
    assert.deepEqual(await saveConfirmed({ ...base, accountId: "conta-2", input: preview.edit, assinatura: preview.assinatura, confirmed: true }), { ok: false, erro: "confirmar" });
    assert.deepEqual(calls, []);
    const ok = await saveConfirmed({ ...base, input: preview.edit, assinatura: preview.assinatura, confirmed: true });
    assert.equal(ok.ok, true);
    assert.deepEqual(calls, ["salvar"]);
  });

  it("a preview made for one business or location does not save on another", async () => {
    const calls: string[] = [];
    const target = { profileId: "business-1", location: LOCAL };
    const preview = prepareEdit(SECRET, "conta-1", target, { descricao: "Nova" });
    assert.ok(preview.ok);
    const base = { segredo: SECRET, accountId: "conta-1", input: preview.edit, assinatura: preview.assinatura, confirmed: true, use: useFake(calls) };
    assert.deepEqual(await saveConfirmed({ ...base, target: { profileId: "business-2", location: LOCAL } }), { ok: false, erro: "confirmar" });
    assert.deepEqual(await saveConfirmed({ ...base, target: { profileId: "business-1", location: "accounts/111/locations/333" } }), { ok: false, erro: "confirmar" });
    assert.deepEqual(calls, []);
  });
});

describe("service changes in the preview", () => {
  it("shows each changed text, the kept price, the new and the removed services", () => {
    const before = [
      { nome: "Banho", descricao: "Para todos os portes", preco: { moeda: "PYG", valor: 120000 } },
      { nome: "Tosa", descricao: "" },
      { nome: "Hotel", descricao: "Diárias" },
    ];
    const after = [
      { nome: "Banho", descricao: "Só cães pequenos" },
      { nome: "Tosa", descricao: "" },
      { nome: "Creche", descricao: "Meio período" },
    ];
    const r = serviceChanges(before, after);
    assert.equal(r.iguais, 1);
    assert.deepEqual(r.mudancas, [
      { tipo: "alterado", antes: before[0], depois: { nome: "Banho", descricao: "Só cães pequenos", preco: { moeda: "PYG", valor: 120000 } } },
      { tipo: "novo", antes: null, depois: after[2] },
      { tipo: "removido", antes: before[2], depois: null },
    ]);
  });
});
