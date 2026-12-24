import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { createTranslator, type Messages } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";

import { SAMPLE_HISTORY, dailyProgress, buildScreen, parseProfile, rawSampleProfile } from "./health";
import { NoReading, NoProfile, HealthScreenContent } from "./screen";
import { readTexts } from "./read-copy";
import type { Translate } from "./types";

const read = (loc: string) => JSON.parse(readFileSync(new URL(`../../../messages/${loc}.json`, import.meta.url), "utf8")) as { app: { health: Record<string, unknown> } } & Messages;
const MSG = { "pt-BR": read("pt-BR"), en: read("en"), es: read("es") };

function translator(loc: keyof typeof MSG): Translate {
  const t = createTranslator({ locale: loc, messages: MSG[loc] as Messages, namespace: "app.health" });
  return t as unknown as Translate;
}

function statusTranslator(loc: keyof typeof MSG): Translate {
  return createTranslator({ locale: loc, messages: MSG[loc] as Messages, namespace: "app.status" }) as unknown as Translate;
}

function leaves(obj: unknown, prefix = ""): string[] {
  if (typeof obj === "string") return [prefix];
  return Object.entries(obj as Record<string, unknown>).flatMap(([k, v]) => leaves(v, prefix ? `${prefix}.${k}` : k));
}

function profile(partial: Record<string, unknown> = {}) {
  const parsed = parseProfile({ ...rawSampleProfile, ...partial });
  assert.equal(parsed.ok, true);
  if (!parsed.ok) throw new Error("perfil");
  return parsed.profile;
}

function screen(loc: keyof typeof MSG, extra: { origem?: "leitura" | "exemplo"; evolucao?: { em: string; nota: number }[]; profile?: Record<string, unknown> } = {}) {
  const origin = extra.origem ?? "leitura";
  const t = buildScreen(profile(extra.profile), extra.evolucao ?? [{ em: "2026-12-02", nota: 74 }], origin);
  return renderToStaticMarkup(<HealthScreenContent tela={t} t={translator(loc)} ts={statusTranslator(loc)} locale={loc} lidaEm={origin === "leitura" ? new Date("2026-12-02T17:30:00Z") : null} leitura={<p data-test="button">botao</p>} storage="x" />);
}

describe("health messages", () => {
  it("the three languages have the same keys and none empty", () => {
    const base = leaves(MSG["pt-BR"].app.health).sort();
    assert.deepEqual(leaves(MSG.en.app.health).sort(), base);
    assert.deepEqual(leaves(MSG.es.app.health).sort(), base);
    for (const loc of Object.keys(MSG) as (keyof typeof MSG)[]) {
      const t = translator(loc);
      for (const key of base) {
        const raw = key.split(".").reduce<unknown>((o, k) => (o as Record<string, unknown>)[k], MSG[loc].app.health);
        assert.ok(typeof raw === "string" && raw.trim(), `${loc} ${key}`);
      }
      assert.ok(t("title"));
    }
  });

  it("every detail the audit can produce exists in the three languages", () => {
    const source = readFileSync(new URL("./health.ts", import.meta.url), "utf8");
    const keys = [...source.matchAll(/chave: "([A-Za-z]+)"/g)].map((m) => m[1]);
    const gaps = keys.filter((key) => /(Falta|Parcial)$/.test(key));
    assert.ok(keys.length >= 24, `só ${keys.length} chaves`);
    for (const loc of Object.keys(MSG) as (keyof typeof MSG)[]) {
      const details = MSG[loc].app.health.detail as Record<string, string>;
      for (const key of keys) assert.ok(details[key], `${loc} detail.${key}`);
      const fixes = MSG[loc].app.health.fix as Record<string, string>;
      assert.deepEqual(Object.keys(fixes).sort(), [...new Set(gaps)].sort(), `${loc} fix`);
    }
  });

  it("gives no forbidden advice: no keywords, city in the name or asking friends for reviews", () => {
    const forbidden = /palavra[- ]chave|keyword|palabra clave|cidade no nome|city in the name|friends?\b|amigos?|familiares|family\b|pedir avalia|ask for reviews|pide reseñas/i;
    for (const loc of Object.keys(MSG) as (keyof typeof MSG)[]) {
      for (const key of leaves(MSG[loc].app.health)) {
        const raw = key.split(".").reduce<unknown>((o, k) => (o as Record<string, unknown>)[k], MSG[loc].app.health) as string;
        assert.doesNotMatch(raw, forbidden, `${loc} ${key}`);
      }
    }
  });
});

describe("visual health status", () => {
  it("the summary is one line of counts with a thin bar and alt text", () => {
    const html = screen("pt-BR");
    const counts = [...html.matchAll(/<li data-state="(ok|partial|missing)"><span class="state-icon"[^>]*>.*?<\/span><strong>(\d+)<\/strong>/g)].map((m) => [m[1], Number(m[2])]);
    assert.deepEqual(counts.map((c) => c[0]), ["missing", "partial", "ok"]);
    assert.equal(counts.reduce((soma, c) => soma + (c[1] as number), 0), 11);
    assert.match(html, /<div class="state-bar" role="img" aria-label="Ok: \d+\. Parcial: \d+\. Faltando: \d+\. Desconhecido: 0\."/);
    assert.equal((html.match(/data-state-summary/g) ?? []).length, 1);
  });

  it("what needs action is a list with the biggest gain first; the rest stays closed", () => {
    const html = screen("pt-BR");
    const act = html.slice(html.indexOf('data-health="act"'), html.indexOf("</ol>", html.indexOf('data-health="act"')));
    const rows = [...act.matchAll(/<li id="fix-([a-z]+)" class="health-fix" data-state="(partial|missing)" data-item="([a-z]+)">(.*?)<\/li>/g)];
    assert.deepEqual(rows.map((m) => m[1]), ["services", "attributes", "description", "photos"]);
    for (const m of rows) {
      assert.equal(m[1], m[3]);
      assert.match(m[4], m[2] === "partial" ? /<b>Parcial<\/b>/ : /<b>Faltando<\/b>/);
    }
    const gains = [...act.matchAll(/>\+(\d+) pts</g)].map((m) => Number(m[1]));
    assert.deepEqual([...gains].sort((a, b) => b - a), gains);
    assert.equal(gains.length, rows.length);
    assert.match(html, /<details class="state-more"><summary>Ver itens em dia \(\d+\)<\/summary>/);
    assert.doesNotMatch(html.slice(html.indexOf('data-health="fixes"'), html.indexOf('data-health="more"')), /<details[^>]*open/);
    const closedItems = html.slice(html.indexOf('data-health="closed"'));
    assert.doesNotMatch(closedItems.slice(0, closedItems.indexOf("</ul>")), /data-state="(missing|partial)"/);
  });

  it("each fix says where to do it, and only the first one is the main button", () => {
    const html = screen("pt-BR");
    assert.match(html, /<a class="oml-btn" aria-label="Editar serviços: Liste os seus serviços" href="\/app\/services">/);
    assert.match(html, /<a class="oml-btn2" href="https:\/\/business\.google\.com\/" target="_blank" rel="noopener noreferrer" aria-label="Abrir o Google: Coloque mais fotos">/);
    assert.equal((html.match(/class="oml-btn"/g) ?? []).length, 1);
  });

  it("a past reading lists what was missing without buttons to fix it", () => {
    const html = renderToStaticMarkup(<HealthScreenContent tela={buildScreen(profile(), [], "leitura")} t={translator("en")} ts={statusTranslator("en")} locale="en" lidaEm={null} leitura={null} storage="x" past />);
    assert.match(html, /What was missing in this reading/);
    assert.doesNotMatch(html, /class="oml-btn2?"/);
  });

  it("data the reading did not bring is unknown (gray), not missing, and goes into the closed block", () => {
    const html = screen("pt-BR", { profile: { claimed: null } });
    assert.match(html, /Ver itens em dia e sem dado \(\d+\)/);
    assert.match(html, /Desconhecido: 1\./);
    const row = html.match(/<li class="state-line" data-state="unknown" data-item="claimed">(.*?)<\/li>/);
    assert.ok(row);
    assert.doesNotMatch(row[1], /Faltando/);
    assert.match(row[1], /state-word">Desconhecido</);
    assert.doesNotMatch(row[1], /state-detail/);
    const inView = html.slice(html.indexOf('data-health="act"'), html.indexOf('data-health="closed"'));
    assert.doesNotMatch(inView, /data-item="claimed"/);
    assert.match(html, /data-state="unknown" data-slot="claimed">.*?Perfil reivindicado: Não veio nesta leitura/);
  });

  it("the state label comes from the right language", () => {
    assert.match(screen("en"), /<b>Missing<\/b>/);
    assert.match(screen("es"), /<b>Falta<\/b>/);
    assert.match(screen("en"), /Show items that are fine \(\d+\)/);
    assert.match(screen("es"), /Ver elementos al día \(\d+\)/);
  });

  it("no repetition: no group subtitles, no biggest gains panel and no points list", () => {
    const html = screen("pt-BR");
    assert.doesNotMatch(html, /Onde mais falta|saude-ganhos|saude-pontos|A leitura não trouxe este dado/);
  });
});

describe("the profile preview", () => {
  it("shows what the reading found and links each gap to its fix", () => {
    const html = screen("en", { profile: { site: "https://www.shop.example/menu?utm=1", services: ["Bath", "Grooming", "Hotel", "Taxi"] } });
    const preview = html.slice(html.indexOf('data-health="listing"'), html.indexOf('data-health="fixes"'));
    assert.match(preview, />shop\.example</);
    assert.match(preview, /<span>Hotel<\/span><span>\+1<\/span>/);
    assert.match(preview, /7 days a week/);
    assert.equal((preview.match(/<i data-on="">/g) ?? []).length, 4 + 7);
    const links = [...preview.matchAll(/data-slot="([a-z]+)" href="#fix-([a-z]+)"/g)].map((m) => [m[1], m[2]]);
    assert.deepEqual(links, [["photos", "photos"], ["description", "description"], ["attributes", "attributes"]]);
    for (const [, target] of links) assert.ok(html.includes(`id="fix-${target}"`));
  });
});

describe("health screen", () => {
  it("real reading: score, items in order of loss, no sample notice", () => {
    const html = screen("pt-BR");
    assert.match(html, /data-origin="reading"/);
    assert.doesNotMatch(html, /data-health="sample"/);
    assert.match(html, /Nota de saúde/);
    assert.match(html, /<strong>74<\/strong>/);
    assert.match(html, /Lido em/);
    assert.match(html, /data-test="button"/);
    const order = [...html.matchAll(/data-item="([a-z]+)"/g)].map((m) => m[1]);
    assert.deepEqual(order.slice(0, 4), ["services", "attributes", "description", "photos"]);
    assert.match(html, /Sem serviços listados</);
    assert.match(html, /\+8 pts/);
  });

  it("a single reading shows the score alone: no chart that could only hold one dot", () => {
    const html = screen("pt-BR");
    assert.doesNotMatch(html, /data-health="history/);
    assert.doesNotMatch(html, /<polyline|<svg class="health-chart/);
    assert.doesNotMatch(html, /pontos desde/);
  });

  it("several points draw the line and state the change", () => {
    const html = screen("pt-BR", { evolucao: dailyProgress([{ em: "2026-11-10T12:00:00Z", nota: 60 }, { em: "2026-12-02T12:00:00Z", nota: 74 }]) });
    assert.match(html, /data-health="history"/);
    assert.match(html, /<polyline/);
    assert.match(html, /\+14 pontos desde 10 de nov\./);
  });

  it("sample: says it is a sample and does not show 'read on'", () => {
    const html = screen("pt-BR", { origem: "exemplo", evolucao: [...SAMPLE_HISTORY] });
    assert.match(html, /data-health="sample"/);
    assert.match(html, /não o seu perfil/);
    assert.match(html, /Histórico de exemplo</);
    assert.doesNotMatch(html, /Lido em/);
  });

  it("a profile with nothing to fix says so in one line", () => {
    const html = screen("pt-BR", { profile: { description: "A".repeat(90), photoCount: 12, attributes: ["a"], services: ["a", "b", "c"] } });
    assert.doesNotMatch(html, /data-health="act"/);
    assert.match(html, /Nada a ajustar</);
    assert.match(html, /Os 11 itens conferidos estão completos/);
  });

  it("EN and ES leave no stray Portuguese", () => {
    const pt = /Nota do perfil|Faltando|faltando|Item por item|Conferência manual|Evolução|Lido em|Sem serviços|Ver itens/;
    for (const loc of ["en", "es"] as const) {
      const html = screen(loc);
      assert.doesNotMatch(html, pt, loc);
      assert.match(html, loc === "en" ? /Health score/ : /Nota de salud/);
    }
    assert.match(screen("en"), /No services listed</);
    assert.match(screen("es"), /Sin servicios listados</);
    assert.match(screen("en", { origem: "exemplo" }), /This is an example, not your profile/);
  });

  it("the Google rating shows and says it stays out of the score", () => {
    assert.match(screen("pt-BR"), /Nota no Google: 4,6, com 128 avaliações\. Fica fora desta nota\./);
    assert.match(screen("en"), /Google rating: 4\.6, with 128 reviews\./);
    assert.match(screen("pt-BR", { profile: { googleRating: null, reviewCount: 0 } }), /Ainda sem nota no Google/);
  });

  it("empty states lead to the profile or to the reading", () => {
    const withoutProfile = renderToStaticMarkup(<NoProfile t={translator("pt-BR")} />);
    assert.match(withoutProfile, /data-health="no-profile"/);
    assert.match(withoutProfile, /href="\/app\/profile"/);
    assert.doesNotMatch(withoutProfile, /\/app\/card/);
    const withoutReading = renderToStaticMarkup(<NoReading nome="Pet Shop Exemplo" t={translator("es")} leitura={<p>botão</p>} />);
    assert.match(withoutReading, /data-health="no-reading"/);
    assert.match(withoutReading, /La lectura consulta Pet Shop Exemplo en Google/);
    assert.equal((withoutReading.match(/health-slot-blank/g) ?? []).length, 8);
    assert.doesNotMatch(withoutReading, /Perfil reclamado|health-gain/);
  });

  it("the manual check lists all seven, folded until asked for, and brings no server state", () => {
    const html = screen("pt-BR");
    assert.match(html, /<details class="oml-fold oml-fold-box"><summary>Conferência manual<\/summary>/);
    assert.doesNotMatch(html.slice(html.indexOf('data-health="more"')), /<details[^>]*open/);
    assert.equal((html.match(/health-manual-line/g) ?? []).length, 7);
    assert.match(html, /aria-pressed="false"/);
  });

  it("what goes to the read button is text only and carries the markers", () => {
    for (const loc of Object.keys(MSG) as (keyof typeof MSG)[]) {
      const texts = readTexts(translator(loc), 11, true);
      for (const [key, value] of Object.entries(texts)) assert.equal(typeof value, "string", `${loc} ${key}`);
      assert.deepEqual(JSON.parse(JSON.stringify(texts)), texts);
      assert.match(texts.feito, /\{rating\}/);
      assert.match(texts.repetido, /\{rating\}/);
      assert.match(texts.repetido, /10/);
      assert.match(texts.erroSaldo, /\{balance\}/);
      assert.match(texts.saldo, /11/);
      assert.match(texts.custo, /3/);
    }
    assert.equal(readTexts(translator("pt-BR"), 0, false).botao, "Ler o perfil agora");
    assert.equal(readTexts(translator("pt-BR"), 0, true).botao, "Ler de novo");
  });
});
