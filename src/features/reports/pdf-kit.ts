import { hexParaRgb } from "@/ui/accessible-color";

const WINANSI: Record<string, number> = {
  "À": 0xc0, "Á": 0xc1, "Â": 0xc2, "Ã": 0xc3, "Ç": 0xc7, "É": 0xc9, "Ê": 0xca, "Í": 0xcd, "Ñ": 0xd1,
  "Ó": 0xd3, "Ô": 0xd4, "Õ": 0xd5, "Ú": 0xda, "Ü": 0xdc, "à": 0xe0, "á": 0xe1, "â": 0xe2, "ã": 0xe3,
  "ç": 0xe7, "é": 0xe9, "ê": 0xea, "í": 0xed, "ñ": 0xf1, "ó": 0xf3, "ô": 0xf4, "õ": 0xf5, "ú": 0xfa,
  "ü": 0xfc, "¡": 0xa1, "¿": 0xbf, "º": 0xba, "ª": 0xaa, "·": 0xb7, "…": 0x85, "–": 0x96, "—": 0x97,
  "×": 0xd7, "“": 0x93, "”": 0x94, "‘": 0x91, "’": 0x92, "•": 0x95,
};

export function literal(text: string): string {
  let out = "";
  for (const ch of text) {
    if (ch === "\\" || ch === "(" || ch === ")") {
      out += "\\" + ch;
      continue;
    }
    const code = ch.codePointAt(0) ?? 63;
    if (code >= 32 && code <= 126) {
      out += ch;
      continue;
    }
    if (code === 0xa0) {
      out += " ";
      continue;
    }
    const win = WINANSI[ch];
    out += win === undefined ? "?" : "\\" + win.toString(8).padStart(3, "0");
  }
  return `(${out})`;
}

export function wrap(text: string, size: number, width: number): string[] {
  const limit = Math.max(10, Math.floor(width / (size * 0.5)));
  const rows: string[] = [];
  let current = "";
  for (const keyword of text.split(/\s+/).filter(Boolean)) {
    const next = current ? `${current} ${keyword}` : keyword;
    if (next.length > limit && current) {
      rows.push(current);
      current = keyword;
    } else current = next;
  }
  if (current) rows.push(current);
  return rows.length ? rows : [""];
}

export const color = (hex: string) => {
  const c = hexParaRgb(hex) ?? { r: 26, g: 26, b: 26 };
  return `${(c.r / 255).toFixed(3)} ${(c.g / 255).toFixed(3)} ${(c.b / 255).toFixed(3)}`;
};

export const NAVY = "#092742";
export const WIDTH = 595.28;
export const HEIGHT = 841.89;
export const MARGIN = 48;
export const UTIL = WIDTH - MARGIN * 2;
export const BASE = 56;

function concatenate(parts: Uint8Array[]): Uint8Array {
  const output = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let cursor = 0;
  for (const p of parts) {
    output.set(p, cursor);
    cursor += p.length;
  }
  return output;
}

export function serialize(flows: string[]): Uint8Array {
  const enc = new TextEncoder();
  const n = flows.length;
  const f1 = 3 + n * 2;
  const f2 = f1 + 1;
  const objects: Uint8Array[] = [
    enc.encode("<< /Type /Catalog /Pages 2 0 R >>"),
    enc.encode(`<< /Type /Pages /Count ${n} /Kids [${Array.from({ length: n }, (_, i) => `${3 + i * 2} 0 R`).join(" ")}] >>`),
  ];
  flows.forEach((flow, i) => {
    const id = 3 + i * 2;
    const body = enc.encode(flow);
    objects.push(
      enc.encode(
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${WIDTH} ${HEIGHT}] /Contents ${id + 1} 0 R /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >> >> >>`,
      ),
    );
    objects.push(concatenate([enc.encode(`<< /Length ${body.length} >>\nstream\n`), body, enc.encode("\nendstream")]));
  });
  objects.push(enc.encode("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>"));
  objects.push(enc.encode("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>"));

  const parts: Uint8Array[] = [new Uint8Array([...enc.encode("%PDF-1.4\n%"), 0xe2, 0xe3, 0xcf, 0xd3, 0x0a])];
  const offsets: number[] = [];
  let cursor = parts[0].length;
  objects.forEach((body, i) => {
    offsets.push(cursor);
    const block = concatenate([enc.encode(`${i + 1} 0 obj\n`), body, enc.encode("\nendobj\n")]);
    parts.push(block);
    cursor += block.length;
  });
  let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const o of offsets) xref += `${String(o).padStart(10, "0")} 00000 n \n`;
  xref += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${cursor}\n%%EOF\n`;
  parts.push(enc.encode(xref));
  return concatenate(parts);
}

const NARROW = 0.28;
const ADVANCE: ReadonlyArray<readonly [characters: string, advance: number]> = [
  ["ijlI|'", 0.23],
  [" .,:;!/\\[]tf", NARROW],
  ["()-r`“”·", 0.34],
  ["ckszvxyJ", 0.5],
  ["wCDHNRUGOQ", 0.75],
  ["mM", 0.84],
  ["W%", 0.92],
  ["ABEKPSVXYFTZL", 0.65],
];
const USUAL_ADVANCE = 0.556;
const BOLD_GAIN = 1.06;

const plain = (character: string) => character.normalize("NFD").charAt(0);

export function textWidth(text: string, size: number, bold = false): number {
  let units = 0;
  for (const character of text) units += ADVANCE.find(([characters]) => characters.includes(plain(character)))?.[1] ?? USUAL_ADVANCE;
  return units * size * (bold ? BOLD_GAIN : 1);
}

export function fitLines(text: string, size: number, width: number, bold = false): string[] {
  const rows: string[] = [];
  let current = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = current ? `${current} ${word}` : word;
    if (current && textWidth(next, size, bold) > width) {
      rows.push(current);
      current = word;
    } else current = next;
  }
  if (current) rows.push(current);
  return rows;
}

const ARC = 0.5523;
const at = (value: number) => value.toFixed(2);

export function boxPath(x: number, y: number, width: number, height: number, radius: number): string {
  const r = Math.max(0, Math.min(radius, width / 2, height / 2));
  const k = r * (1 - ARC);
  const right = x + width;
  const top = y + height;
  return [
    `${at(x + r)} ${at(y)} m`,
    `${at(right - r)} ${at(y)} l`,
    `${at(right - k)} ${at(y)} ${at(right)} ${at(y + k)} ${at(right)} ${at(y + r)} c`,
    `${at(right)} ${at(top - r)} l`,
    `${at(right)} ${at(top - k)} ${at(right - k)} ${at(top)} ${at(right - r)} ${at(top)} c`,
    `${at(x + r)} ${at(top)} l`,
    `${at(x + k)} ${at(top)} ${at(x)} ${at(top - k)} ${at(x)} ${at(top - r)} c`,
    `${at(x)} ${at(y + r)} l`,
    `${at(x)} ${at(y + k)} ${at(x + k)} ${at(y)} ${at(x + r)} ${at(y)} c`,
    "h",
  ].join(" ");
}

export const circlePath = (x: number, y: number, radius: number) => boxPath(x - radius, y - radius, radius * 2, radius * 2, radius);
