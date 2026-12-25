import type { Country } from "./directories";

function normalize(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&amp;/g, " e ")
    .replace(/&/g, " e ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

const STOP_WORDS = new Set([
  "a", "o", "e", "y", "de", "da", "do", "das", "dos", "del", "la", "el", "los", "las", "the", "and", "of",
  "ltda", "me", "mei", "epp", "eireli", "sa", "s", "srl", "sociedad", "anonima", "cia", "inc", "llc",
]);

function significantTokens(text: string): string[] {
  return [...new Set(normalize(text).split(" ").filter((t) => t.length >= 2 && !STOP_WORDS.has(t)))];
}

export function nameMatches(name: string, text: string): boolean {
  const tokens = significantTokens(name);
  if (tokens.length === 0) return false;
  const keywords = new Set(normalize(text).split(" "));
  const found = tokens.filter((t) => keywords.has(t)).length;
  return tokens.length <= 3 ? found === tokens.length : found / tokens.length >= 3 / 4;
}

const digits = (text: string): string => text.replace(/\D/g, "");

export function phoneKey(phone: string): string | null {
  const d = digits(phone);
  return d.length >= 8 ? d.slice(-8) : null;
}

function phoneMatches(text: string): Map<string, string> {
  const findings = new Map<string, string>();
  const withoutPostalCode = text.replace(/\b\d{5}-\d{3}\b/g, " | ");
  for (const m of withoutPostalCode.matchAll(/\+?\(?\d[\d\s().-]{6,18}\d/g)) {
    const raw = m[0];
    const d = digits(raw);
    const withAreaCode = d.length >= 10 && d.length <= 13;
    const local = (d.length === 8 || d.length === 9) && /\d{4,5}[-\s]\d{4}$/.test(raw);
    if (!withAreaCode && !local) continue;
    const key = phoneKey(d);
    if (key && !findings.has(key)) findings.set(key, raw.replace(/\s+/g, " ").trim());
  }
  return findings;
}

export function phonesInText(text: string): string[] {
  return [...phoneMatches(text).keys()];
}

export function firstPhone(text: string): string | null {
  return [...phoneMatches(text).values()][0] ?? null;
}

export type PhoneState = "confere" | "diferente" | "ausente";

export function checkPhone(phone: string | null, text: string): PhoneState {
  const ours = phone ? phoneKey(phone) : null;
  const findings = phonesInText(text);
  if (ours && findings.includes(ours)) return "confere";
  return findings.length > 0 && ours ? "diferente" : "ausente";
}

const STREET_WORDS = new Set([
  "rua", "r", "avenida", "av", "alameda", "al", "travessa", "tv", "praca", "pca", "estrada", "rodovia", "rod", "largo",
  "calle", "avda", "c", "ruta", "camino", "pasaje", "street", "st", "avenue", "ave", "road", "rd", "n", "no", "nro", "numero",
  "sala", "loja", "andar", "conjunto", "bloco", "centro", "bairro", "esq", "esquina", "casi", "entre",
]);

export function addressParts(address: string): { number: string | null; postalCode: string | null; street: string[] } {
  const postalCodeMatch = address.match(/\b\d{5}-?\d{3}\b/);
  const postalCode = postalCodeMatch ? digits(postalCodeMatch[0]) : null;
  const withoutPostalCode = postalCodeMatch ? address.replace(postalCodeMatch[0], " ") : address;
  const first = withoutPostalCode.split(/[,\n]/)[0] ?? withoutPostalCode;
  const numberMatch = withoutPostalCode.match(/\b\d{1,5}\b/);
  const street = significantTokens(first).filter((t) => !STREET_WORDS.has(t) && !/^\d+$/.test(t));
  return { number: numberMatch ? numberMatch[0] : null, postalCode, street };
}

export type AddressState = "confere" | "ausente";

export function checkAddress(address: string | null, text: string): AddressState {
  if (!address) return "ausente";
  const { number, postalCode, street } = addressParts(address);
  if (postalCode && new RegExp(`(^|\\D)${postalCode.slice(0, 5)}[-.\\s]?${postalCode.slice(5)}(\\D|$)`).test(text)) return "confere";
  if (!number || street.length === 0) return "ausente";
  const keywords = new Set(normalize(text).split(" "));
  return keywords.has(number) && street.some((t) => keywords.has(t)) ? "confere" : "ausente";
}

const DDI: ReadonlyArray<[string, Country]> = [
  ["595", "PY"],
  ["598", "UY"],
  ["351", "PT"],
  ["55", "BR"],
  ["54", "AR"],
  ["56", "CL"],
  ["52", "MX"],
  ["57", "CO"],
  ["34", "ES"],
  ["1", "US"],
];

const COUNTRY_NAMES: ReadonlyArray<[RegExp, Country]> = [
  [/\b(brasil|brazil)\b/, "BR"],
  [/\b(paraguay|paraguai)\b/, "PY"],
  [/\b(argentina)\b/, "AR"],
  [/\b(uruguay|uruguai)\b/, "UY"],
  [/\b(chile)\b/, "CL"],
  [/\b(mexico)\b/, "MX"],
  [/\b(colombia)\b/, "CO"],
  [/\b(portugal)\b/, "PT"],
  [/\b(espana|spain|espanha)\b/, "ES"],
  [/\b(usa|united states|estados unidos)\b/, "US"],
];

export function knownCountry(phone: string | null, address: string | null): Country | null {
  const tel = phone?.trim() ?? "";
  if (tel.startsWith("+")) {
    const d = digits(tel);
    for (const [prefix, country] of DDI) if (d.startsWith(prefix)) return country;
  }
  const text = normalize(address ?? "");
  for (const [re, country] of COUNTRY_NAMES) if (re.test(text)) return country;
  return null;
}

export function businessCountry(phone: string | null, address: string | null): Country {
  return knownCountry(phone, address) ?? "BR";
}

export function nationalPhone(phone: string, country: Country): string {
  const tel = phone.trim();
  if (!tel.startsWith("+")) return tel;
  const prefix = DDI.find(([, p]) => p === country)?.[0];
  if (!prefix) return tel;
  const re = new RegExp(`^\\+\\s*${prefix.split("").join("\\s*")}[\\s.-]*`);
  return tel.replace(re, "").trim();
}
