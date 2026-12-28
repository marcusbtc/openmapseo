import { textColor } from "../brand/brand-base";
import type { Translate } from "../copy";
import type { ReportData } from "../report-data";
import { monthName, type ReportLanguage } from "./report-period";
import { reportStory, type Direction } from "../shared-report/report-story";

function escape(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

const HEX = /^#[0-9a-f]{6}$/i;
const TONE: Record<Direction, string> = { up: "#0B6B4C", down: "#A3241B", same: "#4C6074" };
const SEARCHES_SHOWN = 3;
const FIGURES_PER_ROW = 2;
const COLUMN_GAP = `<td width="12" style="font-size:0"><div style="width:12px">&nbsp;</div></td>`;
const ROW_GAP = `<tr><td height="12" style="font-size:0;line-height:12px">&nbsp;</td></tr>`;

type Row = { label: string; value: string; note: string; tone: string };

const cell = ({ label, value, note, tone }: Row) =>
  `<td width="50%" bgcolor="#F1F3EE" style="padding:14px 16px;border-radius:12px;background:#F1F3EE;vertical-align:top"><p style="margin:0;font-size:13px;color:#4C6074">${escape(label)}</p><p style="margin:2px 0 0;font-size:26px;font-weight:600;letter-spacing:-0.02em;color:#092742">${escape(value)}</p><p style="margin:0;font-size:13px;color:${tone}">${escape(note)}</p></td>`;

function figureTable(rows: readonly Row[]): string {
  const lines = Array.from({ length: Math.ceil(rows.length / FIGURES_PER_ROW) }, (_, index) => rows.slice(index * FIGURES_PER_ROW, (index + 1) * FIGURES_PER_ROW));
  return rows.length ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:20px 0 0;border-collapse:separate">${lines.map((line) => `<tr>${line.map(cell).join(COLUMN_GAP)}</tr>`).join(ROW_GAP)}</table>` : "";
}

export function buildEmail(
  d: ReportData,
  brand: { name: string; color: string },
  links: { page: string; pdf: string },
  t: Translate,
  language: ReportLanguage,
  options: { hideNext: boolean } = { hideNext: false },
): { subject: string; html: string } {
  const month = monthName(d.period, language);
  const color = HEX.test(brand.color) ? brand.color : "#1A1A1A";
  const subject = t("emailSubject", { month, client: d.client.name });
  const story = reportStory(d, t, language, options);
  const figures = story.figures.map(({ label, value, change, note }) => ({ label, value, note: change ? `${change.direction === "same" ? "" : `${t(`ui.${change.direction}`)}: `}${change.text}` : note, tone: TONE[change?.direction ?? "same"] }));
  const searches = story.searches
    .slice(0, SEARCHES_SHOWN)
    .map((search) => `<li style="margin:0 0 4px">${escape(search.keyword)}: <b>${search.percent}%</b> <span style="color:${TONE[search.change.direction]}">(${escape(search.change.text)})</span></li>`)
    .join("");
  const html = [
    `<div style="background:#FEFFFA;color:#092742;font-family:Geist,-apple-system,'Segoe UI',Arial,sans-serif;border-top:4px solid ${color}">`,
    `<div style="padding:18px 24px;border-bottom:1px solid #DDE2E0"><p style="margin:0;font-weight:600;font-size:16px">${escape(brand.name)}</p></div>`,
    `<div style="padding:24px">`,
    `<p style="margin:0 0 4px;color:#4C6074;font-size:13px">${escape(t("title"))} · ${escape(month)}</p>`,
    `<h1 style="font-size:26px;letter-spacing:-0.02em;margin:0 0 10px">${escape(d.client.name)}</h1>`,
    `<p style="margin:0;font-size:17px;line-height:1.45">${escape(story.headline)}${story.headlineNote ? ` <span style="color:${TONE[story.headlineDirection]}">${escape(story.headlineNote)}</span>` : ""}</p>`,
    figureTable(figures),
    searches ? `<p style="margin:20px 0 6px;font-size:14px"><b>${escape(t("ui.searchesTitle"))}</b><br><span style="color:#4C6074;font-size:13px">${escape(t("ui.searchesNote"))}</span></p><ul style="margin:0;padding-left:18px;font-size:14px;line-height:1.5">${searches}</ul>` : "",
    `<p style="margin:24px 0 10px"><a href="${escape(links.page)}" style="display:inline-block;padding:13px 24px;border-radius:999px;background:${color};color:${textColor(color)};text-decoration:none;font-weight:600">${escape(t("emailOpen"))}</a></p>`,
    `<p style="margin:0"><a href="${escape(links.pdf)}" style="color:#092742">${escape(t("downloadPdf"))}</a></p>`,
    `</div></div>`,
  ].join("");
  return { subject, html };
}
