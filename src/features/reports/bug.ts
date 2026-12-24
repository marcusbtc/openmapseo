import { z } from "zod";

import { browserName } from "./browser-name";
import { BUG_FREQUENCIES, MAX_EXTRA, MAX_TEXT, MIN_TEXT, BUG_SCREENS } from "./bug-options";

const schema = z.object({
  oQue: z.string().trim().min(MIN_TEXT, "curto").max(MAX_TEXT, "longo"),
  onde: z.enum(BUG_SCREENS),
  frequencia: z.enum(BUG_FREQUENCIES),
  esperado: z.string().trim().max(MAX_EXTRA, "longo"),
  passos: z.string().trim().max(MAX_EXTRA, "longo"),
  tecnico: z.boolean(),
});

export type BugReport = z.infer<typeof schema>;
export type BugReportError = "curto" | "longo" | "invalido";

const text = (f: FormData, name: string) => {
  const v = f.get(name);
  return typeof v === "string" ? v : "";
};

export function readBugReport(f: FormData): { ok: true; bugReport: BugReport } | { ok: false; erro: BugReportError } {
  return readBugReportFields({
    oQue: text(f, "oQue"),
    onde: text(f, "onde"),
    frequencia: text(f, "frequencia"),
    esperado: text(f, "esperado"),
    passos: text(f, "passos"),
    tecnico: f.get("tecnico") === "on",
  });
}

export function readBugReportFields(fields: Record<keyof BugReport, unknown>): { ok: true; bugReport: BugReport } | { ok: false; erro: BugReportError } {
  const r = schema.safeParse(fields);
  if (r.success) return { ok: true, bugReport: r.data };
  const msg = r.error.issues[0]?.message;
  return { ok: false, erro: msg === "curto" || msg === "longo" ? msg : "invalido" };
}

export function emailsDeAdmin(value: string | undefined): string[] {
  const list = (value ?? "")
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter((item) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(item));
  return [...new Set(list)];
}

export function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

export type BugReportContext = {
  email: string;
  nome: string | null;
  business: string | null;
  versao: string;
  browser: string | null;
  onde: string;
  frequencia: string;
};

const TELEGRAM_CHUNK = /[\s\S]{1,2048}(?=\s|$)|[\s\S]{1,2048}/gu;

function technicalDetails(c: BugReportContext, browser: string | null): string {
  return [`Version ${c.versao}`, browser ? `Browser ${browser}` : null, c.business ? `Profile ${c.business}` : null].filter(Boolean).join(" · ");
}

function senderName(c: BugReportContext): string {
  return c.nome ? `${c.nome} <${c.email}>` : c.email;
}

export function bugReportTelegramTexts(r: BugReport, c: BugReportContext): string[] {
  const text = [
    `🐞 Bug report: ${c.onde} · ${c.frequencia}`,
    r.oQue,
    r.esperado ? `Expected\n${r.esperado}` : null,
    r.passos ? `Steps\n${r.passos}` : null,
    [`From ${senderName(c)}`, r.tecnico ? technicalDetails(c, browserName(c.browser)) : null].filter(Boolean).join("\n"),
  ]
    .filter(Boolean)
    .join("\n\n");
  return (text.match(TELEGRAM_CHUNK) ?? []).map((part) => part.trim()).filter(Boolean);
}

const paragraph = (s: string) => escapeHtml(s).replace(/\r?\n/g, "<br>");

export function buildBugReportEmail(r: BugReport, c: BugReportContext): { subject: string; html: string } {
  const summary = r.oQue.replace(/\s+/g, " ").slice(0, 70);
  const subject = `Bug report: ${summary}${r.oQue.length > 70 ? "…" : ""}`;
  const rows = [
    `<p><strong>From:</strong> ${escapeHtml(senderName(c))}</p>`,
    `<p><strong>Where:</strong> ${escapeHtml(c.onde)} · <strong>How often:</strong> ${escapeHtml(c.frequencia)}</p>`,
    `<p><strong>What happened</strong><br>${paragraph(r.oQue)}</p>`,
  ];
  if (r.esperado) rows.push(`<p><strong>What they expected</strong><br>${paragraph(r.esperado)}</p>`);
  if (r.passos) rows.push(`<p><strong>Steps</strong><br>${paragraph(r.passos)}</p>`);
  if (r.tecnico) rows.push(`<p style="color:#555;font-size:13px">${escapeHtml(technicalDetails(c, c.browser?.slice(0, 300) ?? null))}</p>`);
  rows.push(`<p>Reply to this email to answer ${escapeHtml(c.email)}.</p>`);
  return { subject, html: rows.join("") };
}
