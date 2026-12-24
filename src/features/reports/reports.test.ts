import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { PageHeader } from "@/ui/app/page-header";

import { ComingSoonNotice, MapTile } from "./parts";

import { bugReportTelegramTexts, emailsDeAdmin, escapeHtml, readBugReport, buildBugReportEmail } from "./bug-report/bug";
import { BUG_SCREENS, MAX_EXTRA, MAX_TEXT, REPORT_BUG_PATH, reportBugHref, SCREEN_PATHS, screenFromPath } from "./bug-report/bug-options";
import { browserName } from "./bug-report/browser-name";
import { siteDomain } from "./format";

const root = new URL("../../../", import.meta.url);
const read = (c: string) => readFileSync(new URL(c, root), "utf8");

const SCREEN_SECTIONS: Record<string, string[]> = {
  "ai-overview": ["visibility-hero", "answer-board", "answer-reader", "focus-list", "shares", "check-trend"].map((name) => `src/features/ai-overview/${name}.tsx`),
  "search-console": ["results", "notice", "focus-cards", "top-list", "weeks-chart"].map((file) => `src/features/search-console/${file}.tsx`),
  rankings: ["src/features/organic-rank/rank-table.tsx", "src/features/organic-rank/rank-trend.tsx"],
};
const readScreen = (screen: string) => [`src/app/app/${screen}/page.tsx`, ...(SCREEN_SECTIONS[screen] ?? [])].map(read).join("\n");

function form(fields: Record<string, string>): FormData {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
}

const BASE = { oQue: "A grade parou no meio e não terminou", onde: "grid", frequencia: "always", esperado: "", passos: "" };

describe("bug report: form", () => {
  it("accepts a complete report and reads the technical details box", () => {
    const r = readBugReport(form({ ...BASE, tecnico: "on" }));
    assert.ok(r.ok);
    assert.equal(r.bugReport.onde, "grid");
    assert.equal(r.bugReport.tecnico, true);
    const without = readBugReport(form(BASE));
    assert.ok(without.ok);
    assert.equal(without.bugReport.tecnico, false);
  });

  it("rejects short and long text and an option that does not exist", () => {
    assert.deepEqual(readBugReport(form({ ...BASE, oQue: "   bug    " })), { ok: false, erro: "curto" });
    assert.deepEqual(readBugReport(form({ ...BASE, oQue: "x".repeat(4001) })), { ok: false, erro: "longo" });
    assert.deepEqual(readBugReport(form({ ...BASE, passos: "x".repeat(2001) })), { ok: false, erro: "longo" });
    assert.deepEqual(readBugReport(form({ ...BASE, onde: "admin" })), { ok: false, erro: "invalido" });
    assert.deepEqual(readBugReport(form({ ...BASE, frequencia: "" })), { ok: false, erro: "invalido" });
  });
});

describe("bug report: delivery", () => {
  it("only sends to valid emails in OPENMAPSEO_ADMINS, without repeats", () => {
    assert.deepEqual(emailsDeAdmin(undefined), []);
    assert.deepEqual(emailsDeAdmin(" Ada@Example.com , ada@example.com, lixo, , b@c.io "), ["ada@example.com", "b@c.io"]);
  });

  it("escapes all of the person's text in the email", () => {
    const r = readBugReport(form({ ...BASE, oQue: "<script>alert(1)</script> & mais", passos: "1. <b>abrir</b>\n2. rodar", tecnico: "on" }));
    assert.ok(r.ok);
    const { subject, html } = buildBugReportEmail(r.bugReport, {
      email: "dono@example.com",
      nome: "Dono <x>",
      business: "Store \"Teste\"",
      versao: "1.0.0",
      browser: "Mozilla/5.0 <img>",
      onde: "Grid",
      frequencia: "Every time",
    });
    assert.match(subject, /^Bug report: <script>/);
    assert.doesNotMatch(html, /<script>|<b>abrir|<img>|<x>/);
    assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt; &amp; mais/);
    assert.match(html, /1\. &lt;b&gt;abrir&lt;\/b&gt;<br>2\. rodar/);
    assert.match(html, /Version 1\.0\.0/);
    assert.equal(escapeHtml(`"'`), "&quot;&#39;");
  });

  it("without technical details, carries neither version nor browser", () => {
    const r = readBugReport(form(BASE));
    assert.ok(r.ok);
    const { html } = buildBugReportEmail(r.bugReport, { email: "a@b.co", nome: null, business: "Store", versao: "1.0.0", browser: "UA", onde: "Grid", frequencia: "Once" });
    assert.doesNotMatch(html, /Version|UA|Store/);
  });
});

describe("bug report: Telegram text", () => {
  const CONTEXT = { email: "owner@example.com", nome: "Ada", business: "Bright Oak", versao: "1.0.0", browser: "Mozilla/5.0 (Windows NT 10.0) Chrome/142.0.0.0 Safari/537.36", onde: "Rank grid", frequencia: "Every time" };

  it("carries the screen, the text, the sender and a short browser name", () => {
    const r = readBugReport(form({ ...BASE, oQue: "The grid stopped", passos: "1. Open", tecnico: "on" }));
    assert.ok(r.ok);
    assert.deepEqual(bugReportTelegramTexts(r.bugReport, CONTEXT), [
      "🐞 Bug report: Rank grid · Every time\n\nThe grid stopped\n\nSteps\n1. Open\n\nFrom Ada <owner@example.com>\nVersion 1.0.0 · Browser Chrome 142, Windows · Profile Bright Oak",
    ]);
  });

  it("leaves the technical details out when the person unticks them", () => {
    const r = readBugReport(form(BASE));
    assert.ok(r.ok);
    assert.doesNotMatch(bugReportTelegramTexts(r.bugReport, CONTEXT).join(""), /Version|Browser|Bright Oak/);
  });

  it("splits the longest report into messages Telegram accepts, without losing text or breaking an emoji", () => {
    for (const unit of ["word ", "🐞"]) {
      const fill = (max: number) => unit.repeat(Math.floor(max / unit.length)).trim();
      const r = readBugReport(form({ ...BASE, oQue: fill(MAX_TEXT), esperado: fill(MAX_EXTRA), passos: fill(MAX_EXTRA) }));
      assert.ok(r.ok);
      const texts = bugReportTelegramTexts(r.bugReport, CONTEXT);
      assert.ok(texts.length > 1);
      for (const text of texts) {
        assert.ok(text.length <= 4096);
        assert.ok(text.isWellFormed());
      }
      const count = (text: string) => text.split(unit.trim()).length - 1;
      const sent = [r.bugReport.oQue, r.bugReport.esperado, r.bugReport.passos].reduce((sum, text) => sum + count(text), 0);
      assert.equal(count(texts.join("")), sent + (unit === "🐞" ? 1 : 0));
    }
  });
});

describe("bug report: screen it came from", () => {
  it("the menu link carries the current screen, and the form reads it back", () => {
    for (const [screen, path] of Object.entries(SCREEN_PATHS)) {
      const from = new URL(reportBugHref(path), "https://example.com").searchParams.get("from");
      assert.equal(screenFromPath(from), screen);
    }
    assert.equal(screenFromPath("/app/grid/scheduled/new"), "grid");
    assert.equal(screenFromPath("/app/posts/analyze"), "posts");
    assert.equal(reportBugHref(REPORT_BUG_PATH), REPORT_BUG_PATH);
  });

  it("an unknown or outside address chooses nothing", () => {
    for (const path of [undefined, "", "/app/unknown", "/", "https://example.com/app/grid", "//example.com/app/grid"]) assert.equal(screenFromPath(path), null, path);
  });

  it("names common browsers and falls back to a short text", () => {
    assert.equal(browserName("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1"), "Safari 18, iPhone");
    assert.equal(browserName("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36 Edg/142.0.0.0"), "Edge 142, Windows");
    assert.equal(browserName("Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Mobile Safari/537.36"), "Chrome 142, Android");
    assert.equal(browserName("Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:140.0) Gecko/20100101 Firefox/140.0"), "Firefox 140, macOS");
    assert.equal(browserName("account API key oms_abc"), "account API key oms_abc");
    assert.equal(browserName(null), null);
  });
});

describe("research and report screens", () => {
  it("shows the domain of the profile's site", () => {
    assert.equal(siteDomain("https://www.petshop.com.br/contato"), "petshop.com.br");
    assert.equal(siteDomain("petshop.com.br"), "petshop.com.br");
    assert.equal(siteDomain("  "), null);
    assert.equal(siteDomain(null), null);
  });

  it("each screen in the bug report has a name in the three languages", () => {
    for (const loc of ["en", "pt-BR", "es"]) {
      const m = JSON.parse(read(`messages/${loc}.json`)) as { app: { reportBug: { where: Record<string, string> } } };
      assert.deepEqual(Object.keys(m.app.reportBug.where).sort(), [...BUG_SCREENS].sort(), loc);
    }
  });

  it("the screens do not show numbers from the design sample as if they were the person's", () => {
    for (const screen of ["site-audit", "search-console", "ai-overview", "rankings", "reports", "report-bug"]) {
      const source = readScreen(screen);
      assert.doesNotMatch(source, /Pet Shop do Lago|petshopdolago|1,284|18,420|Pet Center|Café Bohemia|#142/, screen);
    }
  });
});

describe("research and report screens: Open Map SEO look", () => {
  const SCREENS = ["site-audit", "search-console", "ai-overview", "rankings", "reports", "report-bug"];

  it("each screen sits on the navy background and does not use the shared header (navy ink, vanishes on navy)", () => {
    for (const screen of SCREENS) {
      const source = read(`src/app/app/${screen}/page.tsx`);
      assert.match(source, /return \(\s*<div className="oml-page">/, screen);
      assert.match(source, /<PageHeader /, screen);
      assert.doesNotMatch(readScreen(screen), /CabecaPagina|cx-button|cx-notice|cx-input|className="cx-report"/, screen);
    }
    const form = read("src/features/reports/bug-report/bug-report.tsx");
    assert.doesNotMatch(form, /cx-button|cx-notice|cx-input/);
  });

  it("its own CSS only uses --oml-* variables and stays scoped to .oml-page", () => {
    const css = read("src/features/reports/reports.css");
    assert.doesNotMatch(css, /var\(--cx-/);
    const selectors = css.replace(/\/\*[\s\S]*?\*\//g, "").match(/^[^{}\n]+(?=\{)/gm) ?? [];
    assert.ok(selectors.length > 0);
    const rules = selectors.map((s) => s.trim()).filter((s) => !s.startsWith("@media "));
    assert.ok(rules.length > 0);
    for (const s of rules) assert.match(s, /^\.oml-page /, s);
  });

  it("the header, the tile and the notice use the oml pieces", () => {
    const header = renderToStaticMarkup(createElement(PageHeader, { title: "Site audit", lede: "Lede" }));
    assert.match(header, /<h1 class="oml-h1">Site audit<\/h1><p class="oml-p">Lede<\/p>/);
    assert.match(header, /^<header class="oml-head"><div class="oml-head-text"><h1 /);
    const empty = renderToStaticMarkup(createElement(MapTile, { rotulo: "Score", nota: "Nota", vazio: "Not checked yet" }));
    assert.match(empty, /^<div class="oml-tile oml-phone-compact">/);
    assert.match(empty, /data-empty=""><span aria-hidden="true">—<\/span><span class="cx-only-reader">Not checked yet<\/span>/);
    const value = renderToStaticMarkup(createElement(MapTile, { rotulo: "Sent", valor: "0", nota: "Nota" }));
    assert.match(value, /<p class="oml-num cx-report-value">0<\/p>/);
    const notice = renderToStaticMarkup(createElement(ComingSoonNotice, { badge: "Soon", titulo: "T", texto: "X" }));
    assert.match(notice, /^<section class="oml-empty" data-soon=""><span class="oml-chip cx-report-badge">Soon<\/span>/);
  });
});
