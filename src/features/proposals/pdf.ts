import { contrast } from "@/ui/accessible-color";
import type { ClientBrand } from "@/features/reports/brand-base";
import { BASE, HEIGHT, MARGIN, NAVY, UTIL, WIDTH, color, literal, serialize, wrap } from "@/features/reports/pdf-kit";

import { firstSteps, type ProposalFindings, type ProposalLanguage, type ProposalOffer } from "./model";

export type Translate = (key: string, values?: Record<string, string | number>) => string;

export type ProposalDocument = { prospectName: string; findings: ProposalFindings; offer: ProposalOffer; createdAt: Date };

export function proposalFileName(name: string): string {
  return name.normalize("NFD").replace(/[^\w-]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "").toLowerCase() || "proposal";
}

export function proposalDate(date: Date, language: ProposalLanguage): string {
  return date.toLocaleDateString(language, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

export type ProposalSection = { id: "health" | "grid" | "reviews" | "steps" | "offer"; title: string; lines: string[]; lead?: string };

function stepLines(f: ProposalFindings, t: Translate): string[] {
  return f.actions.length ? f.actions.map((a) => `${a.title}: ${a.detail}`) : firstSteps(f).map((s) => t(`steps.${s.key}`, s.values));
}

export function proposalSections(p: ProposalDocument, t: Translate, language: ProposalLanguage): ProposalSection[] {
  const num = (n: number, digits = 1) => n.toLocaleString(language, { minimumFractionDigits: digits, maximumFractionDigits: digits });
  const f = p.findings;
  const out: ProposalSection[] = [];
  out.push(
    f.health
      ? { id: "health", title: t("healthTitle"), lead: t("healthScore", { score: f.health.score }), lines: f.hidden?.openItems ? [t("itemsHidden")] : f.health.gaps.map((g) => t("gapLine", { item: t(`items.${g.item}`), state: t(`states.${g.state}`), points: g.pointsLost })) }
      : { id: "health", title: t("healthTitle"), lines: [t("healthNone")] },
  );
  if (f.grids.length) {
    out.push({ id: "grid", title: t("gridTitle"), lines: f.grids.map((g) => t("gridLine", { keyword: g.keyword, arp: g.arp === null ? "—" : num(g.arp), solv: g.solv })) });
  }
  const reviews: string[] = [];
  if (f.reviews) {
    reviews.push(f.reviews.rating === null ? t("youNoRating") : t("youLine", { rating: num(f.reviews.rating), count: f.reviews.count ?? 0 }));
    if (f.reviews.answeredPct !== null) reviews.push(t("answered", { pct: f.reviews.answeredPct }));
  }
  for (const c of f.competitors) {
    reviews.push(c.rating === null ? t("rivalNoRating", { name: c.name }) : c.reviewCount === null ? t("rivalRating", { name: c.name, rating: num(c.rating) }) : t("rivalLine", { name: c.name, rating: num(c.rating), count: c.reviewCount }));
  }
  if (reviews.length) out.push({ id: "reviews", title: t("reviewsTitle"), lines: reviews });
  if (!f.hidden) out.push({ id: "steps", title: t("stepsTitle"), lines: stepLines(f, t) });
  const o = p.offer;
  const offer: string[] = [];
  const price = [o.price, o.period].filter(Boolean).join(" ");
  if (price) offer.push(t("priceLine", { price }));
  for (const item of o.includes) offer.push(item);
  if (o.notes) offer.push(o.notes);
  if (o.validUntil) offer.push(t("validUntil", { date: o.validUntil }));
  out.push({ id: "offer", title: t("offerTitle"), lead: o.planName || undefined, lines: offer.length ? offer : [t("offerEmpty")] });
  return out;
}

export function proposalPdf(p: ProposalDocument, brand: ClientBrand, t: Translate, language: ProposalLanguage): Uint8Array {
  const pages: string[][] = [];
  let current: string[] = [];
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
    for (const paragraph of s.split("\n")) {
      for (const row of wrap(paragraph, size, UTIL - indent)) {
        if (y - size < BASE) newPage();
        text(row, MARGIN + indent, y - size, size, bold, rgb);
        y -= size + 4;
      }
    }
    y -= after;
  };
  const ink = contrast(brand.color, "#FFFFFF") >= 3 ? brand.color : NAVY;
  newPage();
  write(t("kicker"), 11, false, color("#33495E"), 0, 2);
  write(p.prospectName, 22, true, color(NAVY), 0, 2);
  const sub = [p.findings.business.category, p.findings.business.city].filter(Boolean).join(" · ");
  if (sub) write(sub, 11, false, color("#33495E"), 0, 2);
  write(t("preparedBy", { brand: brand.name, date: proposalDate(p.createdAt, language) }), 12, true, color(ink), 0, 14);
  write(t("intro"), 11, false, color("#33495E"), 0, 12);
  for (const s of proposalSections(p, t, language)) {
    if (y - 70 < BASE) newPage();
    current.push(`${color("#DDE2E0")} rg ${MARGIN} ${(y - 1).toFixed(2)} ${UTIL} 0.8 re f`);
    y -= 10;
    write(s.title, 14, true, color(NAVY), 0, 2);
    if (s.lead) write(s.lead, s.id === "offer" ? 16 : 22, true, color(ink), 0, 4);
    s.lines.forEach((l, i) => write(s.id === "steps" ? `${i + 1}. ${l}` : `• ${l}`, 11, false, color("#33495E"), 0, 2));
    y -= 14;
  }
  if (p.findings.readAt) write(t("dataNote", { date: proposalDate(new Date(p.findings.readAt), language) }), 9, false, color("#5B6E80"), 0, 2);
  if (brand.footer) write(brand.footer, 9, false, color("#5B6E80"), 0, 2);
  if (brand.showProduct) write(t("madeWith"), 9, false, color("#5B6E80"), 0, 0);
  return serialize(pages.map((page) => page.join("\n")));
}
