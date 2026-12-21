export type CsvValue = string | number | boolean | null | undefined;

function text(value: CsvValue): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "";
  if (typeof value === "boolean") return value ? "true" : "false";
  return value;
}

export function csvCell(value: CsvValue): string {
  const raw = text(value);
  if (typeof value === "number" || typeof value === "boolean") return raw;
  const safe = /^[=+\-@\t\r]/.test(raw) && !/^[+-]?\d+([.,]\d+)?$/.test(raw) ? `'${raw}` : raw;
  return /[",\r\n]/.test(safe) || safe !== raw ? `"${safe.replaceAll('"', '""')}"` : safe;
}

export function toCsv(header: readonly string[], rows: ReadonlyArray<readonly CsvValue[]>, { bom = false }: { bom?: boolean } = {}): string {
  const lines = [header.map(csvCell).join(","), ...rows.map((row) => row.map(csvCell).join(","))];
  return `${bom ? "\uFEFF" : ""}${lines.join("\r\n")}\r\n`;
}
