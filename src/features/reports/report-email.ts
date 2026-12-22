import { textColor } from "./brand-base";
import type { ReportData } from "./report-data";
import { monthName, type ReportLanguage } from "./report-period";
import { sections, type Translate } from "./report-sections";

function escape(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

const HEX = /^#[0-9a-f]{6}$/i;

export function buildEmail(
  d: ReportData,
  brand: { name: string; color: string },
  links: { pagina: string; pdf: string },
  t: Translate,
  language: ReportLanguage,
): { subject: string; html: string } {
  const month = monthName(d.period, language);
  const color = HEX.test(brand.color) ? brand.color : "#1A1A1A";
  const subject = t("emailSubject", { month, client: d.client.name });
  const parts = sections(d, t, language)
    .map((s) => {
      const highlight = s.destaque ? ` <strong>${escape(s.destaque)}</strong>` : "";
      const rows = (s.brief ?? s.linhas.slice(0, 3)).map((l) => `<li>${escape(l)}</li>`).join("");
      return `<div style="margin:12px 0 0;padding:16px 18px;border-radius:16px;background:#F1F3EE"><p style="margin:0 0 4px;font-size:14px;color:#092742"><b>${escape(s.titulo)}</b>${highlight}</p><ul style="margin:0;padding-left:18px;color:#33495E;font-size:14px;line-height:1.5">${rows}</ul></div>`;
    })
    .join("");
  const html = [
    `<div style="background:#FEFFFA;color:#092742;font-family:Geist,-apple-system,'Segoe UI',Arial,sans-serif">`,
    `<div style="padding:22px 24px;background:#092742;border-bottom:4px solid ${color};border-radius:16px 16px 0 0">`,
    `<p style="margin:0;color:#FEFFFA;font-weight:600;font-size:16px">${escape(brand.name)}</p></div>`,
    `<div style="padding:24px">`,
    `<p style="margin:0 0 4px;color:#33495E;font-size:13px">${escape(t("title"))} · ${escape(month)}</p>`,
    `<h1 style="font-size:24px;letter-spacing:-0.02em;margin:0 0 10px">${escape(d.client.name)}</h1>`,
    `<p style="margin:0 0 8px;color:#33495E">${escape(t("emailIntro", { month, client: d.client.name }))}</p>`,
    parts,
    `<p style="margin:28px 0 10px"><a href="${escape(links.pagina)}" style="display:inline-block;padding:12px 22px;border-radius:999px;background:${color};color:${textColor(color)};text-decoration:none;font-weight:600">${escape(t("emailOpen"))}</a></p>`,
    `<p style="margin:0"><a href="${escape(links.pdf)}" style="color:#092742">${escape(t("downloadPdf"))}</a></p>`,
    `</div></div>`,
  ].join("");
  return { subject, html };
}
