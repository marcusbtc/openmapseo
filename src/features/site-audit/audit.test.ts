import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  audit,
  checkHttps,
  checkMap,
  checkNap,
  checkSchema,
  checkServices,
  checkSpeed,
  choosePages,
  rating,
  pageProblems,
  resultOf,
  visibleText,
  type ParsedPage,
  type AuditedProfile,
} from "./analyze";
import { blockedIp, allowedUrl } from "./network";
import { readPsi, measureSpeed, PSI } from "./speed";

const PROFILE: AuditedProfile = {
  nome: "Clínica Sorriso Feliz",
  telefone: "+55 11 3456-7890",
  endereco: "Rua das Acácias, 120 - Centro, São Paulo - SP",
  cidade: "São Paulo",
  placeId: "ChIJabc123",
  cid: "1234567890",
};

const GOOD = `<!doctype html><html><head>
<title>Clínica Sorriso Feliz | Dentista no Centro</title>
<meta name="description" content="Dentista no centro de São Paulo">
<meta name="viewport" content="width=device-width, initial-scale=1">
<script type="application/ld+json">{"@context":"https://schema.org","@type":"Dentist","name":"Clínica Sorriso Feliz","telephone":"+55 11 3456-7890","address":{"@type":"PostalAddress","streetAddress":"Rua das Acácias, 120"}}</script>
<style>.x{color:red}</style></head><body>
<h1>Clínica Sorriso Feliz</h1>
<p>Clareamento dental e implantes.</p>
<iframe src="https://www.google.com/maps/embed?pb=!1m18&amp;cid=1234567890"></iframe>
<a href="https://maps.app.goo.gl/xyz">Como chegar</a>
<a href="/contato">Contato</a> <a href="/servicos/ortodontia">Ortodontia</a> <a href="/blog/post-1">Blog</a>
<a href="https://outro.com/x">fora</a> <a href="/arquivo.pdf">PDF</a> <a href="tel:+551134567890">Ligar</a>
<footer>Rua das Acácias, 120 – Centro · (11) 3456-7890</footer>
<script>var telefone = "999"</script>
</body></html>`;

const page = (html: string, url = "https://www.sorrisofeliz.com.br/", status = 200, ms = 300): ParsedPage => ({ url, status, html, ms });

describe("site audit: network", () => {
  it("rejects internal, local and reserved IPs, v4 and v6", () => {
    for (const ip of ["127.0.0.1", "10.1.2.3", "172.20.0.1", "192.168.0.10", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "::", "fe80::1", "fd00::1", "::ffff:127.0.0.1", "::ffff:7f00:1", "224.0.0.1", "lixo"])
      assert.equal(blockedIp(ip), true, ip);
    for (const ip of ["8.8.8.8", "142.250.79.36", "2800:3f0:4001:80c::2004", "172.32.0.1"]) assert.equal(blockedIp(ip), false, ip);
  });

  it("only opens public http/https, on the default port, without a password", () => {
    assert.equal(allowedUrl("sorrisofeliz.com.br")?.toString(), "https://sorrisofeliz.com.br/");
    assert.equal(allowedUrl("http://www.site.com/contato#mapa")?.toString(), "http://www.site.com/contato");
    for (const bad of ["", null, "ftp://site.com", "file:///etc/passwd", "http://localhost/", "http://127.0.0.1/", "http://[::1]/", "http://169.254.169.254/latest", "https://site.com:8080/", "https://user:pw@site.com/", "http://intranet/", "http://db.internal/", "javascript:alert(1)"])
      assert.equal(allowedUrl(bad), null, String(bad));
  });
});

describe("site audit: HTML reading", () => {
  it("the visible text carries no script, style or tags", () => {
    const t = visibleText(GOOD);
    assert.match(t, /Clareamento dental/);
    assert.doesNotMatch(t, /var telefone|color:red|<h1>/);
  });

  it("picks internal pages, contact and services first, without files or outside domains", () => {
    const p = choosePages(GOOD, "https://www.sorrisofeliz.com.br/");
    assert.deepEqual(p, ["https://www.sorrisofeliz.com.br/contato", "https://www.sorrisofeliz.com.br/servicos/ortodontia", "https://www.sorrisofeliz.com.br/blog/post-1"]);
  });
});

describe("site audit: checks", () => {
  it("NAP: finds name, phone (without +55) and street, with or without accents", () => {
    assert.equal(checkNap(PROFILE, [page(GOOD)]).state, "ok");
    const without = checkNap(PROFILE, [page("<h1>Clinica Sorriso Feliz</h1><p>Fale conosco</p>")]);
    assert.equal(without.state, "parcial");
    assert.equal(without.values?.missing, "phone,address");
    assert.equal(checkNap({ ...PROFILE, telefone: null, endereco: null }, [page("<p>nada</p>")]).state, "falta");
  });

  it("schema: local business with address and phone; incomplete; Organization; none", () => {
    assert.equal(checkSchema([page(GOOD)]).state, "ok");
    const inc = checkSchema([page(`<script type="application/ld+json">{"@graph":[{"@type":["LocalBusiness"],"name":"X"}]}</script>`)]);
    assert.deepEqual([inc.state, inc.detail], ["parcial", "schemaIncomplete"]);
    assert.equal(checkSchema([page(`<script type="application/ld+json">{"@type":"Organization"}</script>`)]).detail, "schemaOrganization");
    assert.equal(checkSchema([page(`<script type="application/ld+json">{quebrado</script>`)]).state, "falta");
  });

  it("map: embedded pointing to the profile; link only; none", () => {
    const m = checkMap(PROFILE, [page(GOOD)]);
    assert.deepEqual([m.state, m.detail], ["ok", "mapProfile"]);
    assert.equal(checkMap(PROFILE, [page(`<a href="https://www.google.com/maps/dir/?api=1">Rota</a>`)]).detail, "mapLinkOnly");
    assert.equal(checkMap(PROFILE, [page("<p>sem mapa</p>")]).state, "falta");
  });

  it("services: counts the profile's services that show in the page text or address", () => {
    const s = checkServices(["Clareamento dental", "Ortodontia", "Implantes dentários", "Canal"], [page(GOOD), page("<p>oi</p>", "https://www.sorrisofeliz.com.br/servicos/ortodontia")]);
    assert.deepEqual([s.state, s.values?.found, s.values?.total], ["parcial", 2, 4]);
    assert.equal(checkServices([], [page(GOOD)]).state, "sem_dados");
  });

  it("speed: the PageSpeed score or, without it, the response time", () => {
    assert.equal(checkSpeed({ source: "psi", score: 92, lcpMs: 1800 }).state, "ok");
    assert.equal(checkSpeed({ source: "psi", score: 40, lcpMs: null }).state, "falta");
    assert.equal(checkSpeed({ source: "tempo", ms: 2500 }).state, "parcial");
    assert.equal(checkSpeed(null).state, "sem_dados");
  });

  it("https and mobile", () => {
    assert.equal(checkHttps(page(GOOD)).state, "ok");
    assert.equal(checkHttps(page(GOOD, "http://sorrisofeliz.com.br/")).detail, "httpsMissing");
    assert.equal(checkHttps(page("<title>x</title>")).detail, "viewportMissing");
  });

  it("problems per page", () => {
    assert.deepEqual(pageProblems(page(GOOD)), []);
    assert.deepEqual(pageProblems(page("", "https://s.com/x", 404)), ["quebrada"]);
    assert.deepEqual(pageProblems(page(`<meta name="robots" content="noindex,follow"><h1> </h1>`, "http://s.com/", 200, 5000)), [
      "noindex",
      "sem_titulo",
      "sem_descricao",
      "sem_h1",
      "sem_viewport",
      "sem_https",
      "lenta",
    ]);
  });

  it("the score weighs each check and leaves out what has no data", () => {
    assert.equal(rating([{ id: "nap", state: "ok", detail: "" }, { id: "speed", state: "falta", detail: "" }, { id: "services", state: "sem_dados", detail: "" }]), 56);
    assert.equal(rating([]), 0);
  });

  it("audit puts it all together and the stored result comes back the same", () => {
    const r = audit({
      site: "https://www.sorrisofeliz.com.br/",
      perfil: PROFILE,
      servicos: ["Ortodontia"],
      paginas: [page(GOOD), page("", "https://www.sorrisofeliz.com.br/contato", 500)],
      velocidade: { source: "psi", score: 95, lcpMs: 1200 },
      indexadas: 14,
    });
    assert.equal(r.score, 100);
    assert.deepEqual(r.pages, [{ url: "https://www.sorrisofeliz.com.br/contato", problems: ["quebrada"] }]);
    assert.equal(r.toFix, 1);
    assert.deepEqual(resultOf(JSON.parse(JSON.stringify(r))), r);
    assert.equal(resultOf({ site: 1 }), null);
  });
});

describe("site audit: PageSpeed", () => {
  it("reads the score and the LCP, and falls back to null when the API refuses", async () => {
    assert.deepEqual(readPsi({ lighthouseResult: { categories: { performance: { score: 0.734 } }, audits: { "largest-contentful-paint": { numericValue: 2512.4 } } } }), { source: "psi", score: 73, lcpMs: 2512 });
    assert.equal(readPsi({}), null);
    const requests: string[] = [];
    const ok = await measureSpeed("https://s.com/", {
      chave: "k",
      fetch: async (u) => {
        requests.push(u);
        return new Response(JSON.stringify({ lighthouseResult: { categories: { performance: { score: 1 } } } }));
      },
    });
    assert.deepEqual(ok, { source: "psi", score: 100, lcpMs: null });
    const u = new URL(requests[0]);
    assert.equal(`${u.origin}${u.pathname}`, PSI);
    assert.equal(u.searchParams.get("strategy"), "mobile");
    assert.equal(u.searchParams.get("key"), "k");
    assert.equal(await measureSpeed("https://s.com/", { fetch: async () => new Response("{}", { status: 429 }) }), null);
    assert.equal(await measureSpeed("https://s.com/", { fetch: async () => { throw new Error("rede"); } }), null);
  });
});
