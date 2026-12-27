import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { quote } from "@/features/gbp/prices";

import { urlDirectory, countryDirectories } from "./directories";
import { phoneKey, checkAddress, checkPhone, nameMatches, businessCountry, addressParts, nationalPhone, phonesInText } from "./nap";
import {
  candidates,
  checkCitation,
  buildResult,
  ORGANIC_LIVE,
  organicFromBody,
  checkRequests,
  htmlText,
  verifyNow,
  type CheckDeps,
  type NapBase,
  type SearchRequest,
  type StoredCheck,
} from "./check";

const NAP: NapBase = {
  name: "Padaria Pão Quente Ltda",
  address: "Rua Augusta, 1500 - Consolação, São Paulo - SP, 01304-001",
  phone: "+55 11 3333-4444",
  city: "São Paulo",
};

describe("citations: NAP", () => {
  it("the name matches without accents, without suffix and in any case", () => {
    assert.equal(nameMatches(NAP.name, "PADARIA PAO QUENTE - Consolação | Apontador"), true);
    assert.equal(nameMatches(NAP.name, "Padaria Quente"), false);
    assert.equal(nameMatches(NAP.name, "Padaria Pão Doce"), false);
    assert.equal(nameMatches("Clínica Odontológica Sorriso Feliz Centro", "Sorriso Feliz Clinica Odontologica"), true);
    assert.equal(nameMatches("Bar do Zé", "bar ze avenida paulista"), true);
    assert.equal(nameMatches("Ltda", "qualquer coisa"), false);
  });

  it("the phone matches by the last 8 digits, with or without country and area code", () => {
    assert.equal(phoneKey("+55 (11) 3333-4444"), "33334444");
    assert.equal(phoneKey("3333-4444"), "33334444");
    assert.equal(phoneKey("123"), null);
    assert.equal(checkPhone(NAP.phone, "Ligue (11) 3333-4444"), "confere");
    assert.equal(checkPhone(NAP.phone, "Tel: 3333-4444"), "confere");
    assert.equal(checkPhone(NAP.phone, "Tel: (11) 5555-6666"), "diferente");
    assert.equal(checkPhone(NAP.phone, "Sem telefone aqui"), "ausente");
    assert.equal(checkPhone(null, "Tel: (11) 5555-6666"), "ausente");
  });

  it("postal codes and dates do not become a phone, not even next to the number", () => {
    assert.deepEqual(phonesInText("CEP 01304-001"), []);
    assert.deepEqual(phonesInText("Aberto desde 12/03/2020"), []);
    assert.deepEqual(phonesInText("01304-001 (11) 3333-4444"), ["33334444"]);
  });

  it("the address matches by postal code or by number with the street name, and never diverges", () => {
    assert.deepEqual(addressParts(NAP.address!), { number: "1500", postalCode: "01304001", street: ["augusta"] });
    assert.equal(checkAddress(NAP.address, "R. Augusta 1500, São Paulo"), "confere");
    assert.equal(checkAddress(NAP.address, "CEP 01304-001"), "confere");
    assert.equal(checkAddress(NAP.address, "Rua Augusta, São Paulo"), "ausente");
    assert.equal(checkAddress(NAP.address, "Rua Oscar Freire, 1500"), "ausente");
    assert.equal(checkAddress(null, "Rua Augusta 1500"), "ausente");
  });

  it("country from the calling code, else from the address, else Brazil", () => {
    assert.equal(businessCountry("+595 21 123 456", null), "PY");
    assert.equal(businessCountry("+55 11 3333-4444", "Asunción, Paraguay"), "BR");
    assert.equal(businessCountry("021 123 456", "Avda. Mariscal López 1234, Asunción, Paraguay"), "PY");
    assert.equal(businessCountry(null, null), "BR");
    assert.equal(businessCountry("+1 415 555 0100", null), "US");
  });

  it("the phone in the search goes without the +country code", () => {
    assert.equal(nationalPhone("+55 11 3333-4444", "BR"), "11 3333-4444");
    assert.equal(nationalPhone("+595 21 123 456", "PY"), "21 123 456");
    assert.equal(nationalPhone("(11) 3333-4444", "BR"), "(11) 3333-4444");
  });
});

describe("citations: directories", () => {
  it("recognizes the domain and subdomain, never a piece of the name", () => {
    assert.equal(urlDirectory("https://www.facebook.com/padaria")?.id, "facebook");
    assert.equal(urlDirectory("https://m.facebook.com/padaria")?.id, "facebook");
    assert.equal(urlDirectory("https://notfacebook.com/padaria"), null);
    assert.equal(urlDirectory("https://www.apontador.com.br/local/sp/padaria"), countryDirectories("BR").find((d) => d.id === "apontador") ?? null);
    assert.equal(urlDirectory("javascript:alert(1)"), null);
    assert.equal(urlDirectory("não é url"), null);
  });

  it("each country sees the global ones plus its own", () => {
    const br = countryDirectories("BR").map((d) => d.id);
    const py = countryDirectories("PY").map((d) => d.id);
    assert.ok(br.includes("facebook") && br.includes("apontador") && !br.includes("paginasamarillas"));
    assert.ok(py.includes("facebook") && py.includes("paginasamarillas") && !py.includes("apontador"));
  });

  it("every directory has a unique id and an https signup", () => {
    const all = [...new Set([...countryDirectories("BR"), ...countryDirectories("PY"), ...countryDirectories("US"), ...countryDirectories("PT")])];
    assert.equal(new Set(all.map((d) => d.id)).size, all.length);
    for (const d of all) assert.match(d.signupUrl, /^https:\/\//, d.id);
  });
});

function organicBody(items: Array<{ url: string; title: string; description: string; type?: string; domain?: string; breadcrumb?: string }>) {
  return { status_code: 20000, tasks: [{ id: "t1", result: [{ items: items.map((i) => ({ type: "organic", ...i })) }] }] };
}

const LISTINGS = organicBody([
  { url: "https://www.apontador.com.br/local/sp/padaria-pao-quente", title: "Padaria Pão Quente - Apontador", description: "Rua Augusta, 1500. Tel (11) 3333-4444" },
  { url: "https://www.facebook.com/paoquente", title: "Padaria Pão Quente | Facebook", description: "Ligue (11) 9999-0000" },
  { url: "https://guiamais.com.br/sao-paulo/padarias/padaria-pao-quente", title: "Padaria Pão Quente em São Paulo", description: "Padaria na Consolação" },
  { url: "https://www.solutudo.com.br/empresas/sp/outra-padaria", title: "Outra Padaria Qualquer", description: "Tel (11) 7777-8888" },
  { url: "https://padariapaoquente.com.br/", title: "Padaria Pão Quente", description: "Site oficial" },
  { url: "https://www.apontador.com.br/local/sp/padaria-pao-quente?utm=1", title: "repetida", description: "" },
]);

describe("citations: check", () => {
  it("reads only the organic results from the response", () => {
    const body = organicBody([{ url: "https://a.com", title: "A", description: "a" }]);
    (body.tasks[0].result[0].items as unknown[]).push({ type: "local_pack", url: "https://b.com" });
    assert.deepEqual(organicFromBody(body), [{ url: "https://a.com", title: "A", snippet: "a", host: "a.com" }]);
    assert.deepEqual(organicFromBody(null), []);
  });

  it("finds the directory from the breadcrumb when the result link is a search redirect", () => {
    const redirect = "https://google.com/goto?url=CAESabc&gsessionid=x";
    const body = organicBody([{ url: redirect, domain: "google.com", breadcrumb: "https://www.tripadvisor.com.br › Restaurant_Review...", title: "Padaria Pão Quente", description: "x" }]);
    const found = candidates(organicFromBody(body), "BR");
    assert.equal(found.length, 1);
    assert.equal(found[0].directory.id, "tripadvisor");
    assert.equal(found[0].result.url, redirect);
  });

  it("searches the name with the city and the phone without country code, in the right country, without the site: operator", () => {
    const requests = checkRequests(NAP, "BR");
    assert.equal(requests.length, 2);
    assert.ok(requests.every((p) => p.endpoint === ORGANIC_LIVE));
    assert.deepEqual(requests.map((p) => (p.corpo as Array<{ keyword: string }>)[0].keyword), ["Padaria Pão Quente Ltda São Paulo", "11 3333-4444"]);
    assert.equal((requests[0].corpo as Array<{ location_code: number }>)[0].location_code, 2076);
    assert.ok(requests.every((p) => !JSON.stringify(p.corpo).includes("site:")));
    assert.equal(checkRequests({ ...NAP, phone: null }, "BR").length, 1);
  });

  it("consistent, divergent, incomplete listing, and another business's is left out", () => {
    const c = candidates(organicFromBody(LISTINGS), "BR");
    assert.deepEqual(c.map((x) => x.directory.id), ["apontador", "facebook", "guiamais", "solutudo"]);
    const [pointer, facebook, guide, other] = c.map((x) => checkCitation(NAP, x, null));
    assert.equal(pointer?.state, "consistente");
    assert.equal(facebook?.state, "divergente");
    assert.equal(facebook?.phone, "diferente");
    assert.equal(guide?.state, "incompleta");
    assert.equal(other, null);
  });

  it("the page confirms the phone, but a phone only on the page does not become a divergence", () => {
    const [, , guide] = candidates(organicFromBody(LISTINGS), "BR");
    const confirmed = checkCitation(NAP, guide!, "Padaria Pão Quente. Rua Augusta, 1500. Fone 11 3333-4444");
    assert.equal(confirmed?.state, "consistente");
    assert.equal(confirmed?.source, "pagina");
    const footer = checkCitation(NAP, guide!, "Fale com o Guia Mais: (11) 4004-0000");
    assert.equal(footer?.phone, "ausente");
    assert.equal(footer?.state, "incompleta");
  });

  it("builds the result: divergent first, one per directory, missing with signup and consistency", () => {
    const c = candidates(organicFromBody(LISTINGS), "BR");
    const r = buildResult(NAP, "BR", c.map((x) => checkCitation(NAP, x, null)));
    assert.deepEqual(r.citations.map((x) => x.directory), ["facebook", "apontador", "guiamais"]);
    assert.equal(r.consistency, 50);
    assert.equal(r.totalDirectories, countryDirectories("BR").length);
    assert.equal(r.missing.length, r.totalDirectories - 3);
    assert.ok(!r.missing.some((f) => f.directory === "apontador"));
    assert.equal(buildResult(NAP, "BR", []).consistency, null);
  });

  it("HTML text without scripts or tags", () => {
    assert.equal(htmlText("<html><script>var tel='1199998888'</script><p>Tel&nbsp;3333-4444 &amp; mais</p></html>"), "Tel 3333-4444 & mais");
  });
});

function deps(over: Partial<CheckDeps> = {}) {
  const log = { debits: [] as string[], refunds: [] as Array<[number, string]>, storedItems: [] as StoredCheck[], searches: [] as SearchRequest[], pages: [] as string[] };
  const d: CheckDeps = {
    agora: () => new Date("2026-12-13T12:00:00Z"),
    credentials: () => true,
    search: async (p) => {
      log.searches.push(p);
      return { ok: true, corpo: LISTINGS, costMicroUsd: 4000, erro: null };
    },
    pagina: async (url) => {
      log.pages.push(url);
      return null;
    },
    recente: async () => null,
    debitar: async (_account, ref) => {
      log.debits.push(ref);
      return { ok: true, charged: quote("citacoes") };
    },
    refund: async (_account, credits, ref) => {
      log.refunds.push([credits, ref]);
    },
    gravar: async (v) => {
      log.storedItems.push(v);
    },
    ...over,
  };
  return { d, log };
}

const INPUT = { accountId: "conta1", perfilId: "perfil1", nap: NAP, chave: "chave-de-teste-123" };

describe("citations: verifyNow", () => {
  it("charges once, searches twice, stores with the summed cost", async () => {
    const { d, log } = deps();
    const r = await verifyNow(INPUT, d);
    assert.deepEqual(r, { ok: true, found: 3, mismatches: 1, charged: quote("citacoes"), repeated: false });
    assert.deepEqual(log.debits, ["citacoes:perfil1:chave-de-teste-123"]);
    assert.equal(log.searches.length, 2);
    assert.equal(log.storedItems[0]?.costMicroUsd, 8000);
    assert.equal(log.refunds.length, 0);
    assert.equal(log.pages.length, 4);
  });

  it("a recent check or a double click does not charge", async () => {
    const { d, log } = deps({ recente: async () => ({ consistency: 80 }) });
    const r = await verifyNow(INPUT, d);
    assert.equal(r.ok && r.repeated, true);
    assert.equal(log.debits.length, 0);
    assert.equal(log.searches.length, 0);
  });

  it("a failed search refunds the credit", async () => {
    let n = 0;
    const { d, log } = deps({ search: async () => (n++ === 0 ? { ok: true, corpo: LISTINGS, costMicroUsd: 4000, erro: null } : { ok: false, corpo: null, costMicroUsd: 0, erro: "HTTP 500" }) });
    assert.deepEqual(await verifyNow(INPUT, d), { ok: false, codigo: "api" });
    assert.deepEqual(log.refunds, [[quote("citacoes"), "reembolso:citacoes:perfil1:chave-de-teste-123"]]);
    assert.equal(log.storedItems.length, 0);
  });

  it("a search whose task failed inside a good answer refunds the credit, one with no results does not", async () => {
    const answer = (status: number) => ({ ok: true, corpo: { status_code: 20000, tasks: [{ status_code: status, result: null }] }, costMicroUsd: 0, erro: null });
    for (const status of [40200, 50000]) {
      const { d, log } = deps({ search: async () => answer(status) });
      assert.deepEqual(await verifyNow(INPUT, d), { ok: false, codigo: "api" });
      assert.deepEqual(log.refunds, [[quote("citacoes"), "reembolso:citacoes:perfil1:chave-de-teste-123"]]);
      assert.equal(log.storedItems.length, 0);
    }
    const nothing = deps({ search: async () => answer(40102) });
    assert.deepEqual(await verifyNow(INPUT, nothing.d), { ok: true, found: 0, mismatches: 0, charged: quote("citacoes"), repeated: false });
    assert.equal(nothing.log.refunds.length, 0);
  });

  it("a search that throws and a failed store also refund", async () => {
    const launches = deps({ search: async () => Promise.reject(new Error("rede")) });
    assert.deepEqual(await verifyNow(INPUT, launches.d), { ok: false, codigo: "api" });
    assert.equal(launches.log.refunds.length, 1);
    const stores = deps({ gravar: async () => Promise.reject(new Error("banco")) });
    assert.deepEqual(await verifyNow(INPUT, stores.d), { ok: false, codigo: "api" });
    assert.equal(stores.log.refunds.length, 1);
  });

  it("a page that throws does not break the check", async () => {
    const { d } = deps({ pagina: async () => Promise.reject(new Error("bloqueado")) });
    const r = await verifyNow(INPUT, d);
    assert.equal(r.ok, true);
  });

  it("no balance, no key, invalid key or no name: does not search", async () => {
    const withoutBalance = deps({ debitar: async () => ({ ok: false, balance: 1 }) });
    assert.deepEqual(await verifyNow(INPUT, withoutBalance.d), { ok: false, codigo: "saldo", balance: 1 });
    assert.equal(withoutBalance.log.searches.length, 0);
    const withoutKey = deps({ credentials: () => false });
    assert.deepEqual(await verifyNow(INPUT, withoutKey.d), { ok: false, codigo: "sem_acesso" });
    assert.equal(withoutKey.log.debits.length, 0);
    assert.deepEqual(await verifyNow({ ...INPUT, chave: "x" }, deps().d), { ok: false, codigo: "invalido" });
    assert.deepEqual(await verifyNow({ ...INPUT, nap: { ...NAP, name: " " } }, deps().d), { ok: false, codigo: "sem_nap" });
  });

  it("the price is 8 credits", () => {
    assert.equal(quote("citacoes"), 8);
  });
});
