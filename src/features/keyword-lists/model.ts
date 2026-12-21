import { cleanKeyword } from "@/features/campaigns/keywords";
import { foldKey } from "@/features/keywords/types";

export const LIST_NAME_MAX = 80;
export const LISTS_MAX = 50;
export const ITEMS_MAX = 500;
export const PASTE_MAX = 40_000;
export const VOLUME_MAX = 1_000_000_000;
export const CPC_MAX = 100_000;

export type KeywordItem = { keyword: string; volume: number | null; cpc: number | null };

export function readListName(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const name = raw.replace(/\s+/g, " ").trim();
  return name && [...name].length <= LIST_NAME_MAX ? name : null;
}

function unquote(cell: string): string {
  const text = cell.trim();
  return text.length >= 2 && text.startsWith('"') && text.endsWith('"') ? text.slice(1, -1).replace(/""/g, '"') : text;
}

function splitCells(line: string, separator: string): string[] {
  const cells: string[] = [];
  let current = "";
  let quoted = false;
  for (const char of line) {
    if (char === '"') quoted = !quoted;
    if (char === separator && !quoted) {
      cells.push(current);
      current = "";
      continue;
    }
    current += char;
  }
  cells.push(current);
  return cells.map(unquote);
}

export function readVolume(raw: unknown): number | null {
  if (typeof raw === "number") return Number.isInteger(raw) && raw >= 0 && raw <= VOLUME_MAX ? raw : null;
  if (typeof raw !== "string") return null;
  const digits = raw.replace(/[\s.,]/g, "");
  if (!/^\d+$/.test(digits)) return null;
  return readVolume(Number(digits));
}

export function readCpc(raw: unknown): number | null {
  if (typeof raw === "number") return Number.isFinite(raw) && raw >= 0 && raw <= CPC_MAX ? Math.round(raw * 100) / 100 : null;
  if (typeof raw !== "string") return null;
  let text = raw.replace(/[^\d.,]/g, "");
  if (!text) return null;
  const lastComma = text.lastIndexOf(",");
  const lastDot = text.lastIndexOf(".");
  if (lastComma > lastDot) text = text.replace(/\./g, "").replace(",", ".");
  else text = text.replace(/,/g, "");
  if (!/^\d+(\.\d+)?$/.test(text)) return null;
  return readCpc(Number(text));
}

const numeric = (cell: string | undefined) => cell !== undefined && /^[\s$€£R]*[\d.,]+\s*$/.test(cell) && /\d/.test(cell);
const isHeader = (cells: readonly string[]) => /^(keyword|keywords|palavra|palavras|palabra|palabras|termo|term|search term)s?$/i.test(cells[0]?.trim() ?? "");

function separatorOf(line: string): string | null {
  for (const separator of ["\t", ";", ","]) if (line.includes(separator)) return separator;
  return null;
}

function rowItems(line: string, singleLine: boolean): KeywordItem[] {
  const separator = separatorOf(line);
  if (!separator) return [{ keyword: line, volume: null, cpc: null }];
  const cells = splitCells(line, separator);
  const tail = cells.slice(1);
  const sheetRow = tail.length > 0 && tail.length <= 2 && tail.every((cell) => cell.trim() === "" || numeric(cell));
  if (sheetRow && !(singleLine && tail.every((cell) => cell.trim() === ""))) {
    return [{ keyword: cells[0] ?? "", volume: readVolume(cells[1] ?? ""), cpc: readCpc(cells[2] ?? "") }];
  }
  return line.split(/[\t;,]/).map((cell) => ({ keyword: unquote(cell), volume: null, cpc: null }));
}

export function parseKeywordPaste(text: string): KeywordItem[] {
  const lines = text.slice(0, PASTE_MAX).split(/\r?\n/).filter((line) => line.trim() !== "");
  const rows = lines.length > 0 && isHeader(splitCells(lines[0]!, separatorOf(lines[0]!) ?? "\u0000")) ? lines.slice(1) : lines;
  const found: KeywordItem[] = [];
  for (const line of rows) {
    for (const row of rowItems(line, lines.length === 1)) {
      const keyword = cleanKeyword(row.keyword);
      if (!keyword || /^[\d\s.,$€£%-]+$/.test(keyword)) continue;
      found.push({ keyword, volume: row.volume, cpc: row.cpc });
    }
  }
  return mergeItems([], found, Number.MAX_SAFE_INTEGER).items;
}

export function mergeItems(current: readonly KeywordItem[], incoming: readonly KeywordItem[], max = ITEMS_MAX): { items: KeywordItem[]; added: number; skipped: number } {
  const items = current.map((item) => ({ ...item }));
  const index = new Map(items.map((item, i) => [foldKey(item.keyword), i]));
  let added = 0;
  let skipped = 0;
  for (const raw of incoming) {
    const keyword = cleanKeyword(raw.keyword);
    if (!keyword) continue;
    const key = foldKey(keyword);
    const at = index.get(key);
    if (at !== undefined) {
      const kept = items[at]!;
      items[at] = { keyword: kept.keyword, volume: kept.volume ?? readVolume(raw.volume), cpc: kept.cpc ?? readCpc(raw.cpc) };
      continue;
    }
    if (items.length >= max) {
      skipped += 1;
      continue;
    }
    index.set(key, items.length);
    items.push({ keyword, volume: readVolume(raw.volume), cpc: readCpc(raw.cpc) });
    added += 1;
  }
  return { items, added, skipped };
}

export function removeItems(items: readonly KeywordItem[], keywords: readonly string[]): KeywordItem[] {
  const gone = new Set(keywords.map(foldKey));
  return items.filter((item) => !gone.has(foldKey(item.keyword)));
}

export function withVolumes(items: readonly KeywordItem[], read: readonly KeywordItem[]): KeywordItem[] {
  const found = new Map(read.map((row) => [foldKey(row.keyword), row]));
  return items.map((item) => {
    const row = found.get(foldKey(item.keyword));
    return row ? { keyword: item.keyword, volume: row.volume ?? 0, cpc: row.cpc } : item;
  });
}

export function storedItems(json: string): KeywordItem[] {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return [];
  }
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((row) => {
    if (!row || typeof row !== "object") return [];
    const r = row as Record<string, unknown>;
    const keyword = cleanKeyword(r.keyword);
    return keyword ? [{ keyword, volume: readVolume(r.volume), cpc: readCpc(r.cpc) }] : [];
  });
}

export type CsvHeader = { keyword: string; volume: string; cpc: string; cluster: string; intent: string };

function csvCell(value: string | number | null): string {
  if (value === null) return "";
  if (typeof value === "number") return String(value);
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function keywordListCsv(
  items: readonly KeywordItem[],
  groups: ReadonlyMap<string, { cluster: string; intent: string }>,
  header: CsvHeader,
  intentLabel: (intent: string) => string,
): string {
  const rows: Array<Array<string | number | null>> = [[header.keyword, header.volume, header.cpc, header.cluster, header.intent]];
  for (const item of items) {
    const group = groups.get(item.keyword);
    rows.push([item.keyword, item.volume, item.cpc, group?.cluster ?? null, group ? intentLabel(group.intent) : null]);
  }
  return rows.map((row) => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
}
