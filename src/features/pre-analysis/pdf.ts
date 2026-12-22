import { dayText, preAnalysisCopy, presentChecklist, ratingNumber, type PreAnalysisCopy, type PresentedItem } from "./copy";
import type { Report } from "./types";

const CP1252_EXTRA: Record<string, number> = {
  "€": 0x80, "‚": 0x82, "ƒ": 0x83, "„": 0x84, "…": 0x85, "†": 0x86, "‡": 0x87, "ˆ": 0x88, "‰": 0x89,
  "Š": 0x8a, "‹": 0x8b, "Œ": 0x8c, "Ž": 0x8e, "‘": 0x91, "’": 0x92, "“": 0x93, "”": 0x94, "•": 0x95,
  "–": 0x96, "—": 0x97, "˜": 0x98, "™": 0x99, "š": 0x9a, "›": 0x9b, "œ": 0x9c, "ž": 0x9e, "Ÿ": 0x9f,
};

function winAnsi(ch: string): number | null {
  const code = ch.codePointAt(0) ?? 0;
  if (code >= 0xa0 && code <= 0xff) return code;
  return CP1252_EXTRA[ch] ?? null;
}

type Row = { texto: string; tamanho: number; space: number };

const DROPPED = /[\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Emoji_Component}\p{Cf}\p{Co}\p{Cs}\p{So}\p{Mn}\uFE0E\uFE0F]/u;
const KEPT_ASCII = /^[\x20-\x7e]$/;

function encodable(ch: string): boolean {
  return KEPT_ASCII.test(ch) || winAnsi(ch) !== null;
}

export function printable(text: string): string {
  let out = "";
  for (const ch of text.normalize("NFC")) {
    if (/\s/u.test(ch)) {
      out += " ";
      continue;
    }
    if (encodable(ch)) {
      out += ch;
      continue;
    }
    if (DROPPED.test(ch)) continue;
    const base = ch.normalize("NFD").replace(/\p{M}/gu, "");
    if (base && [...base].every(encodable)) {
      out += base;
      continue;
    }
    out += /[\p{L}\p{N}]/u.test(ch) ? "?" : "";
  }
  return out.replace(/ {2,}/g, " ").trim();
}

function literal(text: string): string {
  let out = "";
  for (const ch of text) {
    if (ch === "\\") {
      out += "\\\\";
      continue;
    }
    if (ch === "(" || ch === ")") {
      out += "\\" + ch;
      continue;
    }
    const code = ch.codePointAt(0) ?? 63;
    if (code >= 32 && code <= 126) {
      out += ch;
      continue;
    }
    const win = winAnsi(ch);
    out += win === null ? "" : "\\" + win.toString(8).padStart(3, "0");
  }
  return `(${out})`;
}

function wrap(text: string, limit = 88): string[] {
  const keywords = text.split(/\s+/).filter(Boolean);
  const rows: string[] = [];
  let current = "";
  for (const keyword of keywords) {
    const next = current ? `${current} ${keyword}` : keyword;
    if (next.length > limit && current) {
      rows.push(current);
      current = keyword;
    } else {
      current = next;
    }
  }
  if (current) rows.push(current);
  return rows.length > 0 ? rows : [""];
}

function pdfItems(report: Report, copy: PreAnalysisCopy): PresentedItem[] {
  const items = presentChecklist(report, copy);
  if (!report.pedido.esconderPendencias) return items;
  return items.filter((item) => item.estado === "pronto");
}

function add(rows: Row[], text: string, size: number, space: number) {
  for (const chunk of wrap(printable(text))) rows.push({ texto: chunk, tamanho: size, space });
}

export type PdfBrand = { name: string; footer: string | null; credit: string | null };

function closing(rows: Row[], brand: PdfBrand | undefined): Row[] {
  if (!brand) return rows;
  if (brand.footer) add(rows, brand.footer, 9, 22);
  if (brand.credit) add(rows, brand.credit, 9, brand.footer ? 13 : 22);
  return rows;
}

function rowsOf(report: Report, copy: PreAnalysisCopy, brand?: PdfBrand): Row[] {
  const { t } = copy;
  const { ficha, posts, avaliacoes, concorrentes } = report.readings;
  const noCategory = t("report.noCategory");
  const rows: Row[] = [];
  if (brand) add(rows, brand.name, 12, 24);
  add(rows, report.pedido.profundidade === "rapida" ? t("quickResult") : t("fullResult"), 20, 30);
  add(rows, ficha.nome, 16, 22);
  add(rows, t("report.pdfPlace", { category: ficha.categoria ?? noCategory, address: ficha.endereco ?? t("report.noAddress") }), 11, 16);
  add(rows, t("report.pdfContact", { phone: ficha.telefone ?? t("report.notProvided"), site: ficha.site ?? t("report.notProvided") }), 11, 16);
  add(
    rows,
    t("report.pdfStats", {
      rating: ficha.nota === null ? t("report.noRating") : ratingNumber(ficha.nota, copy),
      reviews: ficha.totalAvaliacoes,
      photos: ficha.totalFotos,
    }),
    11,
    16,
  );
  add(rows, ficha.reivindicado ? t("report.pdfClaimed") : t("report.pdfNotClaimed"), 11, 20);
  if (report.origem === "exemplo") {
    add(rows, t("report.sampleNotice"), 11, 24);
  } else if (report.cobranca.creditos > 0) {
    add(rows, t("report.pdfCharged", { n: report.cobranca.creditos }), 12, 24);
  }
  add(rows, t("ask"), 13, 18);
  for (const item of pdfItems(report, copy)) {
    add(rows, t("report.pdfItem", { label: item.rotulo, detail: item.detalhe }), 11, 15);
  }
  if (report.pedido.profundidade === "rapida") {
    add(rows, t("report.pdfQuickNote"), 11, 16);
    return closing(rows, brand);
  }
  add(rows, t("posts"), 13, 18);
  if (!posts || posts.length === 0) add(rows, t("report.pdfNoPosts"), 11, 15);
  for (const post of posts ?? []) {
    add(rows, t("report.pdfPost", { date: dayText(post.data, copy), kind: post.tipo ?? t("report.update"), text: post.texto ?? t("report.noText") }), 11, 15);
  }
  add(rows, t("reviews"), 13, 18);
  if (!avaliacoes || avaliacoes.length === 0) add(rows, t("report.pdfNoReviews"), 11, 15);
  for (const review of avaliacoes ?? []) {
    add(
      rows,
      t("report.pdfReview", {
        date: dayText(review.data, copy),
        rating: review.nota,
        text: review.texto ?? t("report.noText"),
        reply: review.respondida ? t("report.answered") : t("report.noReply"),
      }),
      11,
      15,
    );
  }
  add(rows, t("competitors"), 13, 18);
  if (!concorrentes || concorrentes.length === 0) add(rows, t("report.pdfNoCompetitors"), 11, 15);
  for (const competitor of concorrentes ?? []) {
    add(rows, t("report.pdfCompetitor", { position: competitor.posicao, name: competitor.nome, category: competitor.categoria ?? noCategory }), 11, 15);
  }
  return closing(rows, brand);
}

function draw(rows: Row[]): string[] {
  const pages: string[] = [];
  let commands = ["BT"];
  let y = 790;
  let opened = false;
  const close = () => {
    if (!opened) return;
    commands.push("ET");
    pages.push(commands.join("\n"));
    commands = ["BT"];
    y = 790;
    opened = false;
  };
  for (const row of rows) {
    if (y - row.space < 56) close();
    if (!opened) {
      commands.push(`/F1 ${row.tamanho} Tf`);
      commands.push(`48 ${y} Td`);
      opened = true;
    } else {
      commands.push(`/F1 ${row.tamanho} Tf`);
      commands.push(`0 -${row.space} Td`);
      y -= row.space;
    }
    commands.push(`${literal(row.texto)} Tj`);
  }
  close();
  return pages;
}

function concatenate(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((soma, part) => soma + part.length, 0);
  const output = new Uint8Array(total);
  let cursor = 0;
  for (const part of parts) {
    output.set(part, cursor);
    cursor += part.length;
  }
  return output;
}

function serialize(objects: Uint8Array[]): Uint8Array {
  const encoder = new TextEncoder();
  const parts: Uint8Array[] = [new Uint8Array([...encoder.encode("%PDF-1.4\n%"), 0xe2, 0xe3, 0xcf, 0xd3, 0x0a])];
  const offsets = [0];
  let cursor = parts[0].length;
  objects.forEach((body, index) => {
    offsets.push(cursor);
    const block = concatenate([encoder.encode(`${index + 1} 0 obj\n`), body, encoder.encode("\nendobj\n")]);
    parts.push(block);
    cursor += block.length;
  });
  let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i += 1) {
    xref += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  xref += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${cursor}\n%%EOF\n`;
  parts.push(encoder.encode(xref));
  return concatenate(parts);
}

export function pdfDe(report: Report, brand?: PdfBrand, copy: PreAnalysisCopy = preAnalysisCopy()): Uint8Array {
  const flows = draw(rowsOf(report, copy, brand)).map((text) => new TextEncoder().encode(text));
  const encoder = new TextEncoder();
  const quantity = flows.length;
  const sourceId = 3 + quantity * 2;
  const objects: Uint8Array[] = [];
  objects.push(encoder.encode("<< /Type /Catalog /Pages 2 0 R >>"));
  const children = Array.from({ length: quantity }, (_, i) => `${3 + i * 2} 0 R`).join(" ");
  objects.push(encoder.encode(`<< /Type /Pages /Count ${quantity} /Kids [${children}] >>`));
  flows.forEach((flow, index) => {
    const pageId = 3 + index * 2;
    objects.push(
      encoder.encode(
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Contents ${pageId + 1} 0 R /Resources << /Font << /F1 ${sourceId} 0 R >> >> >>`,
      ),
    );
    objects.push(
      concatenate([encoder.encode(`<< /Length ${flow.length} >>\nstream\n`), flow, encoder.encode("\nendstream")]),
    );
  });
  objects.push(encoder.encode("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>"));
  return serialize(objects);
}
