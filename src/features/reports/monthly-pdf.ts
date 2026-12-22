import { contrast } from "@/ui/accessible-color";

import { shortDate, monthName, type ReportLanguage } from "./report-period";
import { sections, type Translate } from "./report-sections";
import type { ReportData } from "./report-data";
import type { ReportBrand } from "./brand-base";
import { BASE, HEIGHT, MARGIN, NAVY, UTIL, WIDTH, color, literal, serialize, wrap } from "./pdf-kit";

type Page = string[];

export function reportPdf(d: ReportData, brand: ReportBrand & { showProduct?: boolean }, t: Translate, language: ReportLanguage): Uint8Array {
  const pages: Page[] = [];
  let current: Page = [];
  let y = 0;

  const text = (s: string, x: number, yy: number, size: number, bold: boolean, rgb: string) => {
    current.push(`BT /${bold ? "F2" : "F1"} ${size} Tf ${rgb} rg ${x.toFixed(2)} ${yy.toFixed(2)} Td ${literal(s)} Tj ET`);
  };

  const newPage = () => {
    current = [];
    pages.push(current);
    current.push(`${color(NAVY)} rg 0 ${HEIGHT - 64} ${WIDTH} 64 re f`);
    current.push(`${color(brand.color)} rg 0 ${HEIGHT - 68} ${WIDTH} 4 re f`);
    current.push(`${color(contrast(brand.color, NAVY) >= 3 ? brand.color : "#D1E231")} rg ${MARGIN} ${HEIGHT - 40} 8 8 re f`);
    text(brand.name, MARGIN + 16, HEIGHT - 40, 14, true, color("#FEFFFA"));
    y = HEIGHT - 68 - 36;
  };

  const write = (s: string, size: number, bold = false, rgb = color(NAVY), indent = 0, after = 4) => {
    for (const row of wrap(s, size, UTIL - indent)) {
      if (y - size < BASE) newPage();
      text(row, MARGIN + indent, y - size, size, bold, rgb);
      y -= size + 4;
    }
    y -= after;
  };

  const ink = contrast(brand.color, "#FFFFFF") >= 3 ? brand.color : NAVY;
  newPage();
  const month = monthName(d.period, language);
  write(t("title"), 11, false, color("#33495E"), 0, 2);
  write(d.client.name, 22, true, color(NAVY), 0, 2);
  const sub = [d.client.category, d.client.city].filter(Boolean).join(" · ");
  if (sub) write(sub, 11, false, color("#33495E"), 0, 2);
  write(d.partial ? t("periodPartial", { month }) : t("period", { month }), 12, true, color(ink), 0, 14);

  for (const s of sections(d, t, language)) {
    if (y - 70 < BASE) newPage();
    current.push(`${color("#DDE2E0")} rg ${MARGIN} ${(y - 1).toFixed(2)} ${UTIL} 0.8 re f`);
    y -= 10;
    write(s.titulo, 14, true, color(NAVY), 0, 2);
    if (!s.semNumero) write(s.destaque ?? "—", 26, true, color(s.destaque ? ink : "#93A1AD"), 0, 4);
    for (const l of s.linhas) write(`• ${l}`, 11, false, color("#33495E"), 0, 2);
    y -= 14;
  }

  write(t("footer", { date: shortDate(d.generatedAt, language) }), 9, false, color("#5B6E80"), 0, 2);
  if (brand.footer) write(brand.footer, 9, false, color("#5B6E80"), 0, 2);
  if (brand.showProduct) write(t("madeWith"), 9, false, color("#5B6E80"), 0, 0);

  return serialize(pages.map((p) => p.join("\n")));
}
