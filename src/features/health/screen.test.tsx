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
    assert.ok(keys.length >= 24, `só ${keys.length} chaves`);
    for (const loc of Object.keys(MSG) as (keyof typeof MSG)[]) {
      const details = MSG[loc].app.health.detail as Record<string, string>;
      for (const key of keys) assert.ok(details[key], `${loc} detail.${key}`);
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

  it("only what needs action stays visible (missing, then partial); the rest stays closed", () => {
    const html = screen("pt-BR");
    const act = html.slice(html.indexOf('data-health="act"'), html.indexOf("</ul>", html.indexOf('data-health="act"')));
    const states = [...act.matchAll(/<li class="state-line" data-state="([a-z]+)"/g)].map((m) => m[1]);
    assert.ok(states.length >= 2 && states.length <= 6, `${states.length} linhas à vista`);
    assert.ok(states.every((e) => e === "missing" || e === "partial"));
    assert.deepEqual([...states].sort((a, b) => (a === b ? 0 : a === "missing" ? -1 : 1)), states);
    for (const m of act.matchAll(/<li class="state-line" data-state="(partial|missing)"[^>]*>(.*?)<\/li>/g)) {
      assert.match(m[2], /<svg/);
      assert.match(m[2], m[1] === "partial" ? /state-word">Parcial</ : /state-word">Faltando</);
    }
    assert.match(html, /<details class="state-more"><summary>Ver itens em dia \(\d+\)<\/summary>/);
    assert.doesNotMatch(html.slice(html.indexOf('data-health="summary"'), html.indexOf('data-health="more"')), /<details[^>]*open/);
    assert.doesNotMatch(html, /O que está em dia|O que falta|O que está parcial|data-group/);
    const closedItems = html.slice(html.indexOf('data-health="closed"'));
    assert.doesNotMatch(closedItems.slice(0, closedItems.indexOf("</ul>")), /data-state="(missing|partial)"/);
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
    const aVista = html.slice(html.indexOf('data-health="act"'), html.indexOf('data-health="closed"'));
    assert.doesNotMatch(aVista, /data-item="claimed"/);
  });

  it("the state label comes from the right language", () => {
    assert.match(screen("en"), /state-word">Missing</);
    assert.match(screen("es"), /state-word">Falta</);
    assert.match(screen("en"), /Show items that are fine \(\d+\)/);
    assert.match(screen("es"), /Ver elementos al día \(\d+\)/);
  });

  it("no repetition: no group subtitles, no biggest gains panel and no points list", () => {
    const html = screen("pt-BR");
    assert.doesNotMatch(html, /Onde mais falta|saude-ganhos|saude-pontos|A leitura não trouxe este dado/);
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
    assert.match(html, /−8 pts/);
  });

  it("a single reading shows the score alone: no chart that could only hold one dot", () => {
    const html = screen("pt-BR");
    assert.match(html, /data-columns="1"/);
    assert.doesNotMatch(html, /data-health="history/);
    assert.doesNotMatch(html, /<polyline|<svg class="health-chart/);
    assert.doesNotMatch(html, /pontos desde/);
  });

  it("several points draw the line and state the change", () => {
    const html = screen("pt-BR", { evolucao: dailyProgress([{ em: "2026-11-10T12:00:00Z", nota: 60 }, { em: "2026-12-02T12:00:00Z", nota: 74 }]) });
    assert.match(html, /data-columns="2"/);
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
    assert.equal((withoutReading.match(/class="oml-p"/g) ?? []).length, 1);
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
