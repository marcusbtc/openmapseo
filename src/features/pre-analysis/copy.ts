import en from "../../../messages/en.json";

import { formatDate } from "@/platform/i18n/dates";
import { parseLocale, type Locale } from "@/platform/i18n/locale";
import { translator, type Translate } from "@/platform/i18n/translator";

import type { DayHours, HoursBand, ItemAsk, Level, Listing, Report } from "./types";

export type PreAnalysisCopy = { t: Translate; locale: Locale };

export type PresentedItem = {
  id: ItemAsk["id"];
  rotulo: string;
  estado: ItemAsk["estado"];
  level: Level;
  levelText: string;
  why: string;
  detalhe: string;
};

const KNOWN_ATTRIBUTES: Readonly<Record<string, string>> = en.app.pre.report.attribute;
const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;
const MONDAY_UTC = Date.UTC(2024, 0, 1);
const WHOLE_DAY = 24 * 60 - 1;

export function preAnalysisCopy(language?: string | null): PreAnalysisCopy {
  const locale = parseLocale(language ?? undefined);
  return { t: translator(locale, "app.pre"), locale };
}

export function ratingNumber(rating: number, copy: PreAnalysisCopy): string {
  return new Intl.NumberFormat(copy.locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(rating);
}

export function dayText(iso: string | null, copy: PreAnalysisCopy): string {
  if (!iso) return copy.t("report.undated");
  const time = new Date(iso);
  return Number.isNaN(time.getTime()) ? copy.t("report.undated") : formatDate(time, copy.locale, { dateStyle: "medium" });
}

function weekdayName(day: number, copy: PreAnalysisCopy): string {
  return new Intl.DateTimeFormat(copy.locale, { weekday: "short", timeZone: "UTC" }).format(new Date(MONDAY_UTC + day * DAY_MS));
}

function clock(minutes: number, copy: PreAnalysisCopy): string {
  return new Intl.DateTimeFormat(copy.locale, { hour: "numeric", minute: "2-digit", timeZone: "UTC" }).format(new Date(MONDAY_UTC + minutes * MINUTE_MS));
}

function bandText(band: HoursBand, copy: PreAnalysisCopy): string {
  if (band.opens === 0 && band.closes >= WHOLE_DAY) return copy.t("report.openAllDay");
  return copy.t("report.hoursBand", { opens: clock(band.opens, copy), closes: clock(band.closes, copy) });
}

function sameBands(a: HoursBand[], b: HoursBand[]): boolean {
  return a.length === b.length && a.every((band, i) => band.opens === b[i]?.opens && band.closes === b[i]?.closes);
}

export function hoursText(days: DayHours[], copy: PreAnalysisCopy): string {
  const groups: { first: number; last: number; bands: HoursBand[] }[] = [];
  for (const day of [...days].sort((a, b) => a.day - b.day)) {
    const previous = groups.at(-1);
    if (previous && previous.last === day.day - 1 && sameBands(previous.bands, day.bands)) previous.last = day.day;
    else groups.push({ first: day.day, last: day.day, bands: day.bands });
  }
  return groups
    .map((group) => {
      const days = group.first === group.last ? weekdayName(group.first, copy) : copy.t("report.dayRange", { first: weekdayName(group.first, copy), last: weekdayName(group.last, copy) });
      return copy.t("report.hoursDay", { days, hours: group.bands.map((band) => bandText(band, copy)).join(", ") });
    })
    .join("; ");
}

function humanAttribute(id: string): string {
  const text = id.replace(/^(has|is|offers|serves|accepts|pay|welcomes|requires|allows)_/, "").replace(/_/g, " ").trim();
  return text ? text[0].toUpperCase() + text.slice(1) : id;
}

export function attributeName(id: string, copy: PreAnalysisCopy): string {
  return Object.hasOwn(KNOWN_ATTRIBUTES, id) ? copy.t(`report.attribute.${id}`) : humanAttribute(id);
}

function finding(item: ItemAsk, listing: Listing, copy: PreAnalysisCopy): string {
  const { rating, recent, overall, analysed } = item.values;
  return copy.t(`report.found.${item.id}`, {
    ...item.values,
    level: item.level,
    ...(rating === undefined ? {} : { text: ratingNumber(rating, copy) }),
    ...(recent === undefined ? {} : { recentText: ratingNumber(recent, copy), overallText: ratingNumber(overall, copy) }),
    ...(analysed === undefined ? {} : { total: analysed + 1, category: listing.categoria ?? copy.t("report.noCategory") }),
  });
}

function detail(item: ItemAsk, listing: Listing, copy: PreAnalysisCopy): string {
  switch (item.id) {
    case "descricao": {
      const text = listing.descricao?.trim();
      if (!text) return finding(item, listing, copy);
      return item.level === "good" ? text : `${text} ${finding(item, listing, copy)}`;
    }
    case "servicos":
      return listing.servicos.join(", ");
    case "atributos":
      return listing.atributos.length ? listing.atributos.map((a) => attributeName(a, copy)).join(", ") : copy.t("report.noAttributes");
    case "horario":
      return listing.horario?.length ? hoursText(listing.horario, copy) : copy.t("report.noHours");
    case "faq-no-site":
      return listing.faqNoSite ? copy.t("report.faqYes") : copy.t("report.faqNo");
    case "phone":
      return listing.telefone?.trim() || finding(item, listing, copy);
    case "website":
      return listing.site?.trim() || finding(item, listing, copy);
    default:
      return finding(item, listing, copy);
  }
}

export function presentChecklist(report: Report, copy: PreAnalysisCopy): PresentedItem[] {
  return report.checklist.map((item) => ({
    id: item.id,
    rotulo: copy.t(`report.items.${item.id}.label`),
    estado: item.estado,
    level: item.level,
    levelText: copy.t(`report.level.${item.level}`),
    why: copy.t(`report.items.${item.id}.why`),
    detalhe: detail(item, report.readings.ficha, copy),
  }));
}
