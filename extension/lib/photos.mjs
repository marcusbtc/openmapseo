const MONTH = {
  jan: 1, january: 1, janeiro: 1, enero: 1, ene: 1,
  feb: 2, february: 2, fevereiro: 2, febrero: 2, fev: 2,
  mar: 3, march: 3, marco: 3, marzo: 3,
  apr: 4, april: 4, abril: 4, abr: 4,
  may: 5, maio: 5, mayo: 5, mai: 5,
  jun: 6, june: 6, junho: 6, junio: 6,
  jul: 7, july: 7, julho: 7, julio: 7,
  aug: 8, august: 8, agosto: 8, ago: 8,
  sep: 9, sept: 9, september: 9, setembro: 9, set: 9, septiembre: 9,
  oct: 10, october: 10, outubro: 10, octubre: 10, out: 10,
  nov: 11, november: 11, novembro: 11, noviembre: 11,
  dec: 12, december: 12, dezembro: 12, diciembre: 12, dez: 12, dic: 12,
};

export function photosOn(value) {
  return value === true;
}

export function parseDate(text) {
  const clean = text.trim().toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/\./g, "").replace(/\s+de\s+/, " ");
  const iso = clean.match(/^(\d{4})-(\d{2})(?:-\d{2})?$/);
  if (iso) return monthYear(Number(iso[1]), Number(iso[2]));
  const bar = clean.match(/^(\d{1,2})\/(\d{4})$/);
  if (bar) return monthYear(Number(bar[2]), Number(bar[1]));
  const name = clean.match(/^([a-z]+)\s+(\d{4})$/);
  const table = MONTH;
  if (name && table[name[1]]) return monthYear(Number(name[2]), table[name[1]]);
  return null;
}

function monthYear(year, month) {
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12 || year < 1990 || year > 2100) return null;
  return { year: year, month: month };
}

export function readDates(input) {
  if (!photosOn(input.enabled)) return { enabled: false, photosByMonth: {}, lastYear: 0 };
  const now = input.now ?? Date.now();
  const limit = new Date(now);
  limit.setUTCMonth(limit.getUTCMonth() - 12);
  const cutoff = Date.UTC(limit.getUTCFullYear(), limit.getUTCMonth(), 1);
  const photosByMonth = {};
  let lastYear = 0;
  const texts = Array.isArray(input.texts) ? input.texts : [];
  for (const item of texts) {
    if (typeof item !== "string") continue;
    const data = parseDate(item);
    if (!data) continue;
    const key = `${data.year}-${String(data.month).padStart(2, "0")}`;
    photosByMonth[key] = (photosByMonth[key] ?? 0) + 1;
    if (Date.UTC(data.year, data.month - 1, 1) >= cutoff) lastYear += 1;
  }
  return { enabled: true, photosByMonth: photosByMonth, lastYear: lastYear };
}
