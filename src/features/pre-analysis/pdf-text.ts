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

export function literal(text: string): string {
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
