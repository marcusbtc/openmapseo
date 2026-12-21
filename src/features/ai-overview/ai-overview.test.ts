import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { CURRENT_PRICE } from "@/features/gbp/prices";
import { mentionsName, nameForms, readAssistant, readGoogle, clearSearches, sameSite, negritos, parseReading, aiRequest, summarize, suggestSearches, type VerifiedRow } from "./read";
import { runCost, verify, type VerifyDeps, type StoredRow } from "./check";

const profile = { id: "p1", name: "Clínica Sorriso Feliz - Dentista em Curitiba", site: "https://www.sorrisofeliz.com.br/contato" };

const serpComAio = {
  status_code: 20000,
  cost: 0.004,
  tasks: [
    {
      status_code: 20000,
      result: [
        {
          items: [
            {
              type: "ai_overview",
              asynchronous_ai_overview: true,
              items: [
                {
                  type: "ai_overview_element",
                  title: null,
                  text: "Em Curitiba, a Clinica Sorriso Feliz e a Odonto Prime são bem avaliadas.",
                  markdown: "Em Curitiba, a **Clinica Sorriso Feliz** e a **Odonto Prime** são bem avaliadas.\n\n**Preço:** varia.",
                  references: [
                    { type: "ai_overview_reference", source: "Sorriso Feliz", domain: "sorrisofeliz.com.br", url: "https://sorrisofeliz.com.br/", title: "Início" },
                    { type: "ai_overview_reference", source: "Doctoralia", domain: "www.doctoralia.com.br", url: "https://www.doctoralia.com.br/x", title: "Dentistas" },
                  ],
                },
              ],
            },
            { type: "organic", url: "https://x.com" },
          ],
        },
      ],
    },
  ],
};

const serpWithoutAio = { tasks: [{ status_code: 20000, result: [{ items: [{ type: "organic", url: "https://x.com" }] }] }] };

const chatgpt = {
  tasks: [
    {
      status_code: 20000,
      result: [
        {
          markdown: "Algumas opções: Odonto Prime e Dente de Ouro.",
          sources: [{ type: "chat_gpt_source", domain: "guia.com.br", url: "https://guia.com.br/a", title: "Guia" }],
          brand_entities: [{ type: "chat_gpt_brand_entity", title: "Odonto Prime" }],
          items: [
            { type: "chat_gpt_text", markdown: "Algumas opções: Odonto Prime e Dente de Ouro.", sources: [{ domain: "guia.com.br", url: "https://guia.com.br/a" }] },
            { type: "chat_gpt_local_businesses", items: [{ type: "chat_gpt_local_businesses_element", title: "Dente de Ouro" }, { title: "Clínica Sorriso Feliz" }] },
          ],
        },
      ],
    },
  ],
};

describe("AI overview: reading", () => {
  it("the name counts with or without accents and without the suffix after the dash", () => {
    assert.deepEqual(nameForms(profile.name), ["clinica sorriso feliz dentista em curitiba", "clinica sorriso feliz"]);
    assert.equal(mentionsName("A CLINICA sorriso feliz atende", profile.name), true);
    assert.equal(mentionsName("Sorriso Feliz atende", profile.name), false);
    assert.equal(mentionsName("a Clínica Sorriso Felizes", profile.name), false);
  });

  it("the site is a source by subdomain too, never by a lookalike domain", () => {
    assert.equal(sameSite("blog.sorrisofeliz.com.br", profile.site), true);
    assert.equal(sameSite("sorrisofeliz.com.br", profile.site), true);
    assert.equal(sameSite("outrosorrisofeliz.com.br", profile.site), false);
    assert.equal(sameSite("sorrisofeliz.com.br", null), false);
  });

  it("reads Google's AI answer: text, sources, cited, site and others in bold", () => {
    const l = readGoogle(serpComAio, profile)!;
    assert.equal(l.hasAnswer, true);
    assert.equal(l.cited, true);
    assert.equal(l.siteIsSource, true);
    assert.deepEqual(l.sources.map((f) => f.domain), ["sorrisofeliz.com.br", "doctoralia.com.br"]);
    assert.deepEqual(l.others, ["Odonto Prime"]);
  });

  it("without the ai_overview item it is a reading with no answer, not a failure", () => {
    assert.deepEqual(readGoogle(serpWithoutAio, profile), { hasAnswer: false, text: "", sources: [], others: [], cited: false, siteIsSource: false });
    assert.equal(readGoogle({ tasks: [{ result: null }] }, profile), null);
  });

  it("reads ChatGPT: cited from the local business list, others without its own", () => {
    const l = readAssistant(chatgpt, profile)!;
    assert.equal(l.cited, true);
    assert.equal(l.siteIsSource, false);
    assert.deepEqual(l.sources.map((f) => f.domain), ["guia.com.br"]);
    assert.deepEqual(l.others, ["Dente de Ouro", "Odonto Prime"]);
  });

  it("bold that is a label or a long phrase does not become a name", () => {
    assert.deepEqual(negritos("**Preço:** x **Odonto Prime** **muito barato** **Uma frase longa demais para ser nome aqui**"), ["Odonto Prime"]);
  });

  it("searches: no empty ones, no repeats and five at most", () => {
    assert.deepEqual(clearSearches([" dentista  em Curitiba ", "Dentista em Curitíba", "", 3, "a", "b", "c", "d", "e"]), ["dentista em Curitiba", "a", "b", "c", "d"]);
    assert.deepEqual(suggestSearches(["{categoria} em {cidade}", "{categoria} perto de mim"], "Dentista", null), ["dentista perto de mim"]);
    assert.deepEqual(suggestSearches(["{categoria} em {cidade}"], null, "Curitiba"), []);
    assert.deepEqual(suggestSearches(["{category} in {city}", "{category} near me"], "Dentist", "Austin"), ["dentist in Austin", "dentist near me"]);
    assert.deepEqual(suggestSearches(["{category} in {city}", "{category} near me"], "Dentist", null), ["dentist near me"]);
  });

  it("the Google request loads the async AI answer; only the ChatGPT request forces web search", () => {
    assert.deepEqual(aiRequest("google", "dentista", "BR"), {
      endpoint: "serp/google/organic/live/advanced",
      corpo: [{ keyword: "dentista", location_name: "Brazil", language_code: "pt", device: "desktop", depth: 10, load_async_ai_overview: true }],
    });
    assert.deepEqual(aiRequest("chatgpt", "dentista", "PY").corpo, [{ keyword: "dentista", location_name: "Paraguay", language_code: "es", force_web_search: true }]);
    assert.deepEqual(aiRequest("gemini", "dentista", "PY").corpo, [{ keyword: "dentista", location_name: "Paraguay", language_code: "es" }]);
  });

  it("what comes back from the database is checked; the summary counts only the good rows", () => {
    assert.equal(parseReading({ text: "x" }), null);
    const good = readGoogle(serpComAio, profile)!;
    assert.deepEqual(parseReading(JSON.parse(JSON.stringify(good))), good);
    const rows: VerifiedRow[] = [
      { busca: "a", motor: "google", ok: true, feitaEm: new Date(), leitura: good },
      { busca: "a", motor: "chatgpt", ok: true, feitaEm: new Date(), leitura: readAssistant(chatgpt, profile) },
      { busca: "b", motor: "google", ok: true, feitaEm: new Date(), leitura: readGoogle(serpWithoutAio, profile) },
      { busca: "c", motor: "gemini", ok: false, feitaEm: new Date(), leitura: null },
    ];
    assert.deepEqual(summarize(rows), { verificadas: 3, comResposta: 2, citado: 2, siteFonte: 1, mostCited: { nome: "Odonto Prime", vezes: 2 } });
  });
});

function deps(responses: Record<string, unknown>, balance = 100) {
  const state = { saldo: balance, debitos: [] as Array<{ q: number; ref: string }>, refunds: [] as Array<{ c: number; ref: string }>, storedItems: [] as StoredRow[], calls: 0 };
  const d: VerifyDeps = {
    agora: () => new Date("2026-12-13T00:00:00Z"),
    credentials: () => true,
    async chamar(p) {
      state.calls += 1;
      const body = responses[p.endpoint];
      if (body === "erro") return { ok: false, corpo: null, costMicroUsd: 0, erro: "HTTP 500" };
      return { ok: true, corpo: body, costMicroUsd: 4000, erro: null };
    },
    async alreadyRan(_c, run) {
      return state.storedItems.filter((g) => g.run === run).length;
    },
    async debitar(_c, item, q, ref) {
      const cost = q * CURRENT_PRICE[item];
      if (state.debitos.some((x) => x.ref === ref)) return { ok: true, charged: 0 };
      if (cost > state.saldo) return { ok: false, saldo: state.saldo };
      state.saldo -= cost;
      state.debitos.push({ q, ref });
      return { ok: true, charged: cost };
    },
    async refund(_c, c, ref) {
      if (state.refunds.some((x) => x.ref === ref)) return;
      state.saldo += c;
      state.refunds.push({ c, ref });
    },
    async gravar(l) {
      state.storedItems.push(...l);
    },
  };
  return { d, estado: state };
}

const INPUT = { accountId: "c1", perfil: profile, buscas: ["dentista em Curitiba", "melhor dentista"], motores: ["google", "chatgpt", "gemini"], pais: "BR" as const, chave: "chave-12345" };

describe("AI overview: run", () => {
  const cost = runCost(2, ["google", "chatgpt", "gemini"]);

  it("costs the table price per search and place", () => {
    assert.equal(CURRENT_PRICE.visaoIaBusca, 2);
    assert.equal(cost, 12);
    assert.equal(runCost(0, ["google"]), 0);
  });

  it("charges once, stores one row per search and place and does not charge again with the same key", async () => {
    const { d, estado } = deps({
      "serp/google/organic/live/advanced": serpComAio,
      "ai_optimization/chat_gpt/llm_scraper/live/advanced": chatgpt,
      "ai_optimization/gemini/llm_scraper/live/advanced": chatgpt,
    });
    const r = await verify({ ...INPUT, confirmedCost: cost }, d);
    assert.deepEqual(r, { ok: true, feitas: 6, falharam: 0, citado: 6, charged: 12, repetida: false });
    assert.equal(estado.saldo, 88);
    assert.equal(estado.storedItems.length, 6);
    assert.ok(estado.storedItems.every((g) => g.creditos === 2 && g.run === "p1:chave-12345"));
    const again = await verify({ ...INPUT, confirmedCost: cost }, d);
    assert.equal(again.ok && again.repetida, true);
    assert.equal(estado.saldo, 88);
    assert.equal(estado.calls, 6);
  });

  it("refunds the credit only for the failed calls", async () => {
    const { d, estado } = deps({
      "serp/google/organic/live/advanced": serpWithoutAio,
      "ai_optimization/chat_gpt/llm_scraper/live/advanced": chatgpt,
      "ai_optimization/gemini/llm_scraper/live/advanced": "erro",
    });
    const r = await verify({ ...INPUT, confirmedCost: cost }, d);
    assert.deepEqual(r, { ok: true, feitas: 4, falharam: 2, citado: 2, charged: 8, repetida: false });
    assert.equal(estado.saldo, 92);
    assert.deepEqual(estado.refunds, [{ c: 4, ref: "reembolso:visao-ia:p1:chave-12345" }]);
    assert.equal(estado.storedItems.filter((g) => !g.ok).length, 2);
  });

  it("a task with an error status counts as a failure; all failing refunds everything", async () => {
    const { d, estado } = deps({
      "serp/google/organic/live/advanced": { tasks: [{ status_code: 40501, result: null }] },
      "ai_optimization/chat_gpt/llm_scraper/live/advanced": "erro",
      "ai_optimization/gemini/llm_scraper/live/advanced": "erro",
    });
    const r = await verify({ ...INPUT, confirmedCost: cost }, d);
    assert.deepEqual(r, { ok: false, codigo: "api" });
    assert.equal(estado.saldo, 100);
  });

  it("does not charge without balance, with a cost different from the confirmed one or without credentials", async () => {
    const little = deps({}, 5);
    assert.deepEqual(await verify({ ...INPUT, confirmedCost: cost }, little.d), { ok: false, codigo: "saldo", saldo: 5, custo: 12 });
    assert.equal(little.estado.calls, 0);
    const other = deps({});
    assert.deepEqual(await verify({ ...INPUT, confirmedCost: 6 }, other.d), { ok: false, codigo: "confirmar", custo: 12 });
    assert.equal(other.estado.saldo, 100);
    const without = deps({});
    without.d.credentials = () => false;
    assert.deepEqual(await verify({ ...INPUT, confirmedCost: cost }, without.d), { ok: false, codigo: "sem_acesso" });
  });

  it("rejects an invalid key, no search or no place before anything else", async () => {
    const { d, estado } = deps({});
    assert.deepEqual(await verify({ ...INPUT, chave: "x", confirmedCost: cost }, d), { ok: false, codigo: "invalido" });
    assert.deepEqual(await verify({ ...INPUT, buscas: [" "], confirmedCost: cost }, d), { ok: false, codigo: "sem_buscas" });
    assert.deepEqual(await verify({ ...INPUT, motores: ["bing"], confirmedCost: cost }, d), { ok: false, codigo: "sem_motor" });
    assert.equal(estado.saldo, 100);
  });

  it("if storing fails, refunds what was left charged", async () => {
    const { d, estado } = deps({
      "serp/google/organic/live/advanced": serpComAio,
      "ai_optimization/chat_gpt/llm_scraper/live/advanced": chatgpt,
      "ai_optimization/gemini/llm_scraper/live/advanced": chatgpt,
    });
    d.gravar = async () => {
      throw new Error("banco");
    };
    assert.deepEqual(await verify({ ...INPUT, confirmedCost: cost }, d), { ok: false, codigo: "api" });
    assert.equal(estado.saldo, 100);
  });
});

describe("AI overview: screen", () => {
  it("the screen no longer says the checks are coming soon", () => {
    const source = readFileSync("src/app/app/ai-overview/page.tsx", "utf8");
    assert.doesNotMatch(source, /ComingSoonNotice/);
    assert.match(source, /<VerifyAi/);
  });
});
