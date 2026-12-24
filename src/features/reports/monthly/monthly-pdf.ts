import { contrast } from "@/ui/accessible-color";

import type { ReportBrand } from "../brand/brand-base";
import type { Translate } from "../copy";
import { boxPath, circlePath, color, fitLines, HEIGHT, literal, MARGIN, NAVY, serialize, textWidth, UTIL, WIDTH } from "../pdf-kit";
import type { ReportData } from "../report-data";
import { monthName, shortDate, type ReportLanguage } from "./report-period";
import { areaSummary, reportStory, type Direction, type ReportStory, type SearchMap } from "../shared-report/report-story";

const INK = { soft: "#4C6074", body: "#33495E", ghost: "#FEFFFA", onNavy: "#D5DDE5", track: "#E6E9E2", card: "#F1F3EE", chart: "#3071A1", chartSoft: "#BCD1DF", up: "#0B6B4C", down: "#A3241B" } as const;
const BAND = { first: "#7FD8A6", second: "#F2C46B", third: "#EC7E65", outside: "#B1432C" } as const;
const LINE = 1.4;
const GAP = 12;
const BOTTOM = 52;
const FULL_BAR = 62;

type Style = { size: number; bold?: boolean; ink?: string; align?: "left" | "right" | "center" };

class Sheet {
  readonly pages: string[][] = [];
  y = 0;

  constructor(private readonly brand: string) {
    this.open();
  }

  open() {
    this.pages.push([]);
    this.box(0, HEIGHT - 6, WIDTH, 6, this.brand, 0);
    this.y = HEIGHT - 40;
  }

  room(height: number) {
    if (this.y - height < BOTTOM) this.open();
  }

  shape(path: string, fill: string) {
    this.pages.at(-1)!.push(`${color(fill)} rg ${path} f`);
  }

  box(x: number, bottom: number, width: number, height: number, fill: string, radius = 10) {
    this.shape(boxPath(x, bottom, width, height, radius), fill);
  }

  text(value: string, x: number, baseline: number, { size, bold = false, ink = NAVY, align = "left" }: Style) {
    const width = align === "left" ? 0 : textWidth(value, size, bold);
    const start = align === "right" ? x - width : align === "center" ? x - width / 2 : x;
    this.pages.at(-1)!.push(`BT /${bold ? "F2" : "F1"} ${size} Tf ${color(ink)} rg ${start.toFixed(2)} ${baseline.toFixed(2)} Td ${literal(value)} Tj ET`);
  }

  write(value: string, style: Style, x = MARGIN, width = UTIL) {
    for (const line of fitLines(value, style.size, width, style.bold)) {
      this.room(style.size * LINE);
      this.text(line, x, this.y - style.size, style);
      this.y -= style.size * LINE;
    }
  }

  heading(value: string, below: number) {
    this.room(below + 40);
    this.y -= 8;
    this.write(value, { size: 14, bold: true });
    this.y -= 6;
  }
}

const toneOf = (direction: Direction) => (direction === "up" ? INK.up : direction === "down" ? INK.down : INK.soft);

function drawMap(sheet: Sheet, map: SearchMap, t: Translate) {
  const height = 214;
  sheet.room(height + GAP);
  const bottom = sheet.y - height;
  sheet.box(MARGIN, bottom, UTIL, height, "#061D33", 14);
  const left = MARGIN + 20;
  const top = sheet.y;
  const summary = areaSummary(map.area.pins);
  const panel = 190;
  fitLines(map.keyword, 11, panel).slice(0, 2).forEach((line, index) => sheet.text(line, left, top - 30 - index * 14, { size: 11, ink: INK.onNavy }));
  sheet.text(`${map.percent}%`, left, top - 92, { size: 46, bold: true, ink: INK.ghost });
  fitLines(t("ui.mapSentence"), 11, panel).forEach((line, index) => sheet.text(line, left, top - 112 - index * 15, { size: 11, ink: INK.ghost }));
  sheet.text(map.change.text, left, top - 146, { size: 10, ink: map.change.direction === "up" ? BAND.first : map.change.direction === "down" ? "#F7A097" : INK.onNavy });
  const bands = [
    [BAND.first, t("ui.band.top"), summary.first],
    [BAND.second, t("ui.band.middle"), summary.second],
    [BAND.third, t("ui.band.bottom"), summary.third],
    [BAND.outside, t("ui.band.outside"), summary.outside],
  ] as const;
  bands.forEach(([fill, label, count], index) => {
    const x = left + (index % 2) * 96;
    const y = bottom + 42 - Math.floor(index / 2) * 18;
    sheet.shape(circlePath(x + 4, y + 3, 4), fill);
    sheet.text(`${label}: ${count}`, x + 13, y, { size: 9, ink: INK.onNavy });
  });

  const span = height - 48;
  const cell = span / Math.max(1, map.size - 1);
  const pin = Math.min(11, cell * 0.42);
  const startX = MARGIN + UTIL - 28 - span;
  for (const [row, column, rank] of map.area.pins) {
    const x = startX + column * cell;
    const y = top - 24 - row * cell;
    const fill = rank === null || rank > 20 ? BAND.outside : rank <= 3 ? BAND.first : rank <= 10 ? BAND.second : BAND.third;
    sheet.shape(circlePath(x, y, pin), fill);
    if (pin >= 6) sheet.text(rank === null ? "–" : String(rank), x, y - pin * 0.32, { size: pin * 0.9, bold: true, ink: fill === BAND.outside ? INK.ghost : NAVY, align: "center" });
  }
  sheet.y = bottom - GAP;
}

function drawFigures(sheet: Sheet, story: ReportStory) {
  if (!story.figures.length) return;
  const height = 80;
  sheet.room(height + GAP);
  const width = (UTIL - GAP * (story.figures.length - 1)) / story.figures.length;
  story.figures.forEach((figure, index) => {
    const x = MARGIN + index * (width + GAP);
    sheet.box(x, sheet.y - height, width, height, INK.card);
    sheet.text(figure.label, x + 12, sheet.y - 20, { size: 9, ink: INK.soft });
    sheet.text(figure.value, x + 12, sheet.y - 46, { size: 22, bold: true });
    const line = figure.change?.text ?? figure.note;
    sheet.text(fitLines(line, 9, width - 20)[0] ?? "", x + 12, sheet.y - 64, { size: 9, bold: figure.change !== null, ink: figure.change ? toneOf(figure.change.direction) : INK.soft });
  });
  sheet.y -= height + GAP;
}

function drawSearches(sheet: Sheet, story: ReportStory, t: Translate) {
  if (story.searches.length < 2 && story.maps.length) return;
  if (!story.searches.length) return;
  sheet.heading(t("ui.searchesTitle"), 60);
  sheet.write(t("ui.searchesNote"), { size: 10, ink: INK.soft });
  sheet.y -= 6;
  const barX = MARGIN + 210;
  const barWidth = 150;
  for (const search of story.searches) {
    sheet.room(20);
    const base = sheet.y - 11;
    sheet.text(fitLines(search.keyword, 11, 200)[0] ?? "", MARGIN, base, { size: 11 });
    sheet.box(barX, base, barWidth, 7, INK.track, 4);
    if (search.percent > 0) sheet.box(barX, base, Math.max(7, (barWidth * search.percent) / 100), 7, INK.chart, 4);
    sheet.text(`${search.percent}%`, barX + barWidth + 40, base, { size: 11, bold: true, align: "right" });
    sheet.text(search.change.text, WIDTH - MARGIN, base, { size: 9, ink: toneOf(search.change.direction), align: "right" });
    sheet.y -= 20;
  }
  sheet.y -= 6;
}

function drawContacts(sheet: Sheet, contacts: NonNullable<ReportStory["contacts"]>, t: Translate) {
  const height = Math.max(contacts.parts.length * 28, contacts.months.length > 1 ? 104 : 0);
  sheet.heading(t("ui.contactsTitle"), height);
  const top = sheet.y;
  const column = (UTIL - 40) / 2;
  const most = Math.max(1, ...contacts.parts.map((part) => part.value));
  contacts.parts.forEach((part, index) => {
    const y = top - 12 - index * 28;
    sheet.text(part.label, MARGIN, y, { size: 10, ink: INK.body });
    sheet.text(part.text, MARGIN + column, y, { size: 10, bold: true, align: "right" });
    sheet.box(MARGIN, y - 10, column, 6, INK.track, 3);
    sheet.box(MARGIN, y - 10, Math.max(6, (column * part.value) / most), 6, INK.chart, 3);
  });
  if (contacts.months.length > 1) {
    const highest = Math.max(1, ...contacts.months.map((month) => month.value));
    const start = MARGIN + column + 40;
    const slot = column / contacts.months.length;
    const floor = top - 92;
    contacts.months.forEach((month, index) => {
      const middle = start + slot * index + slot / 2;
      const tall = Math.max(3, (FULL_BAR * month.value) / highest);
      sheet.box(middle - slot * 0.34, floor, slot * 0.68, tall, month.current ? INK.chart : INK.chartSoft, 3);
      sheet.text(month.text, middle, floor + tall + 5, { size: 8, bold: month.current, align: "center" });
      sheet.text(month.label, middle, floor - 12, { size: 8, ink: INK.soft, align: "center" });
    });
  }
  sheet.y = top - height - 8;
}

function drawList(sheet: Sheet, title: string, items: ReadonlyArray<{ title: string; detail: string | null }>, mark: (index: number) => string | null) {
  if (!items.length) return;
  sheet.heading(title, 30);
  items.forEach((item, index) => {
    sheet.room(18);
    const label = mark(index);
    const middle = sheet.y - 8;
    sheet.shape(circlePath(MARGIN + 8, middle, label ? 8 : 3), label ? NAVY : INK.up);
    if (label) sheet.text(label, MARGIN + 8, middle - 3, { size: 9, bold: true, ink: INK.ghost, align: "center" });
    sheet.write(item.title, { size: 11, bold: item.detail !== null }, MARGIN + 26, UTIL - 26);
    if (item.detail) sheet.write(item.detail, { size: 10, ink: INK.body }, MARGIN + 26, UTIL - 26);
    sheet.y -= 5;
  });
}

export type ReportPdfBrand = ReportBrand & { showProduct?: boolean };

export function reportPdf(d: ReportData, brand: ReportPdfBrand, t: Translate, language: ReportLanguage, options: { hideNext: boolean } = { hideNext: false }): Uint8Array {
  const story = reportStory(d, t, language, options);
  const month = monthName(d.period, language);
  const sheet = new Sheet(brand.color);

  sheet.shape(circlePath(MARGIN + 5, sheet.y - 6, 5), contrast(brand.color, INK.ghost) >= 1.3 ? brand.color : NAVY);
  sheet.text(brand.name, MARGIN + 18, sheet.y - 10, { size: 12, bold: true });
  sheet.text(`${t("title")} · ${d.partial ? t("periodPartial", { month }) : t("period", { month })}`, WIDTH - MARGIN, sheet.y - 10, { size: 10, ink: INK.soft, align: "right" });
  sheet.y -= 40;
  sheet.write(d.client.name, { size: 26, bold: true });
  const about = [d.client.category, d.client.city].filter(Boolean).join(" · ");
  if (about) sheet.write(about, { size: 11, ink: INK.soft });
  sheet.y -= 8;
  sheet.write(story.headline, { size: 14 });
  if (story.headlineNote) sheet.write(story.headlineNote, { size: 14, ink: toneOf(story.headlineDirection) });
  sheet.y -= 12;

  if (story.maps[0]) drawMap(sheet, story.maps[0], t);
  drawFigures(sheet, story);
  if (story.contacts) drawContacts(sheet, story.contacts, t);
  drawSearches(sheet, story, t);
  drawList(
    sheet,
    t("ui.doneTitle", { month: story.month }),
    story.done.map((title) => ({ title, detail: null })),
    () => null,
  );
  drawList(sheet, t("ui.nextTitle", { month: story.nextMonth }), story.next, (index) => String(index + 1));
  for (const group of story.details) {
    sheet.heading(group.title, 24);
    for (const line of group.lines) sheet.write(line, { size: 10, ink: INK.body });
    sheet.y -= 4;
  }

  sheet.room(48);
  sheet.y -= 14;
  const closing = [t("ui.preparedBy", { brand: brand.name }), brand.footer, t("footer", { date: shortDate(d.generatedAt, language) }), brand.showProduct ? t("madeWith") : null];
  for (const line of closing) if (line) sheet.write(line, { size: 9, ink: INK.soft });

  return serialize(sheet.pages.map((page) => page.join("\n")));
}
