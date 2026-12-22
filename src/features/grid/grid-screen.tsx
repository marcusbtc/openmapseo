import { Target, Users } from "lucide-react";
import type { ReactNode } from "react";

import {
  SAMPLE_GRID,
  searchMaps,
  rankBand,
  readKeyword,
  readSize,
  gridListCost,
  mosaicSlot,
  osmMosaic,
  gridSummary,
  DEFAULT_LEVEL,
  DEFAULT_SIZE,
  LEVEL_DEPTH,
  oddSizes,
  spacingKm,
  STEP_METERS,
  type PinOffset,
  type SpacingMeters,
  type GridLevel,
  type RankBand,
  RANK_BAND_ATTR,
  type Mosaic,
  type GridSummary,
  type GridPoint,
  type GridSize,
} from "@/features/grid/model";
import type { Competitor } from "@/features/grid/scan";
import { BusinessPin } from "@/features/grid/business-pin";
import { centerDistanceKm, movedCenter } from "@/features/grid/grid-center";
import { gridMetrics, type GridMetrics } from "@/features/grid/metrics";
import type { Center, Place } from "@/features/grid/lattice";
import { PageHeader } from "@/ui/app/page-header";
import { dateFormatter } from "@/platform/i18n/dates";

export type PointView = {
  row: number;
  column: number;
  rank: number | null;
  left: number;
  topo: number;
  band: RankBand;
  center: boolean;
};

type WhoRow = {
  chave: string;
  nome: string;
  voce: boolean;
  categoria: string | null;
  bands: Array<{ band: RankBand; rotulo: PointView }>;
  resumo: GridSummary;
  metrics: GridMetrics;
};

export type VistaGrade = {
  fonte: "exemplo" | "real";
  nome: string;
  palavra: string;
  tamanho: GridSize;
  level: GridLevel;
  custom: boolean;
  spacingKm: number;
  creditos: number;
  mosaic: Mosaic;
  pontos: PointView[];
  resumo: GridSummary;
  metrics: GridMetrics;
  centerKm: number | null;
  businessSlot: Place | null;
  quem: WhoRow[];
  lidaEm: Date | null;
};

function visibleSlot(place: Place): Place | null {
  return place.left >= 0 && place.left <= 100 && place.topo >= 0 && place.topo <= 100 ? place : null;
}

function buildView(input: {
  fonte: VistaGrade["fonte"];
  nome: string;
  palavra: string;
  tamanho: GridSize;
  level?: GridLevel;
  pins?: readonly PinOffset[] | null;
  spacing?: SpacingMeters;
  pontos: GridPoint[];
  concorrentes: readonly Competitor[];
  lidaEm: Date | null;
  business?: Center | null;
  gridCenter?: Center | null;
}): VistaGrade {
  const { tamanho } = input;
  const depth = LEVEL_DEPTH[input.level ?? DEFAULT_LEVEL];
  const moved = input.business ? movedCenter(input.business, input.gridCenter ?? null) : null;
  const spacing = input.spacing ?? STEP_METERS;
  const level = input.level ?? DEFAULT_LEVEL;
  const mosaic = osmMosaic(input.pontos);
  const middle = (tamanho - 1) / 2;
  const points = input.pontos.map(
    (point): PointView => ({
      row: point.row,
      column: point.column,
      rank: point.rank,
      band: rankBand(point.rank),
      center: point.row === middle && point.column === middle,
      ...mosaicSlot(point, mosaic),
    }),
  );
  const summary = gridSummary(input.pontos, tamanho);
  const rowOf = (key: string, name: string, you: boolean, category: string | null, ranks: ReadonlyArray<number | null>): WhoRow => {
    const withRank = points.map((p, i) => ({ ...p, rank: ranks[i] ?? null, band: rankBand(ranks[i] ?? null) }));
    return { chave: key, nome: name, voce: you, categoria: category, bands: withRank.map((p) => ({ band: p.band, rotulo: p })), resumo: gridSummary(withRank, tamanho), metrics: gridMetrics(withRank, depth) };
  };
  const who = [
    rowOf("voce", input.nome, true, null, input.pontos.map((p) => p.rank)),
    ...input.concorrentes.filter((c) => c.ranks.length === points.length).map((c) => rowOf(c.key, c.name, false, c.category, c.ranks)),
  ].sort((a, b) => a.resumo.nearbyAverage - b.resumo.nearbyAverage || Number(b.voce) - Number(a.voce));
  return {
    fonte: input.fonte,
    nome: input.nome,
    palavra: input.palavra,
    tamanho,
    level,
    custom: (input.pins ?? null) !== null || spacing !== STEP_METERS,
    spacingKm: spacingKm(spacing),
    creditos: gridListCost(level, input.pontos.length),
    mosaic,
    resumo: summary,
    metrics: gridMetrics(input.pontos, depth),
    centerKm: moved && input.business ? centerDistanceKm(input.business, moved) : null,
    businessSlot: moved && input.business ? visibleSlot(mosaicSlot(input.business, mosaic)) : null,
    pontos: points,
    quem: who,
    lidaEm: input.lidaEm,
  };
}

export function vistaGrade(input: { rawSize?: string; rawKeyword?: string | string[] }): VistaGrade {
  const size = readSize(input.rawSize, DEFAULT_SIZE);
  const result = searchMaps({
    palavra: readKeyword(input.rawKeyword),
    center: SAMPLE_GRID.center,
    tamanho: size,
  });
  return buildView({ fonte: "exemplo", nome: SAMPLE_GRID.nome, palavra: result.palavra, tamanho: size, pontos: result.pontos, concorrentes: [], lidaEm: null });
}

export function readingView(input: {
  nome: string;
  leitura: {
    palavra: string;
    tamanho: GridSize;
    level?: GridLevel;
    pins?: readonly PinOffset[] | null;
    spacing?: SpacingMeters;
    pontos: GridPoint[];
    concorrentes: readonly Competitor[];
    lidaEm: Date;
    center?: Center | null;
    gridCenter?: Center | null;
  };
}): VistaGrade {
  const { leitura } = input;
  return buildView({
    fonte: "real",
    nome: input.nome,
    palavra: leitura.palavra,
    tamanho: leitura.tamanho,
    level: leitura.level,
    pins: leitura.pins,
    spacing: leitura.spacing,
    pontos: leitura.pontos,
    concorrentes: leitura.concorrentes,
    lidaEm: leitura.lidaEm,
    business: leitura.center ?? null,
    gridCenter: leitura.gridCenter ?? null,
  });
}

export const GRID_TEXTS_EN = {
  title: "Rank grid",
  credits: "{n} credits",
  aria: "Rank grid",
  size: "Grid size",
  top: "1 to 3",
  mid: "4 to 10",
  low: "11 to 20",
  out: "Out of the top 20",
  note: "Example data, not a real Maps search",
  reading: "“{keyword}” on a {n}×{n} grid, searched {date}",
  readingLevel: "“{keyword}” on a {n}×{n} grid, searched {date} · {level}",
  levelPremium: "Premium, top 20",
  levelUltra: "Ultra, top 100",
  mapCredit: "Map ©",
  outside: "outside the top {n}",
  row: "Row {row}, column {col}",
  rank: "rank {n}",
  keyword: "Keyword",
  sizeValue: "{n}×{n}, {step} km apart",
  show: "Show the grid",
  cost: "Scan cost",
  summary: "Grid summary",
  average: "All pins",
  bands: "Pins by rank",
  whoTitle: "Who shows up around you",
  whoLede: "Every business found at the {n} pins, ranked by nearby average",
  whoMore: "Show the other {n} businesses",
  whoRest: "Other businesses",
  colBusiness: "Business",
  colPins: "Rank at each pin",
  colNearby: "Nearby average",
  colTop3: "Top 3 pins",
  top3Share: "Top 3 share",
  top3Count: "{top3} of {total} pins",
  colFound: "Found at",
  you: "You",
  pinsAria: "Rank at each of the {n} pins for {name}",
  othersEmpty: "Run a real grid to see the other businesses that show up at each pin",
  nearbyTitle: "How nearby average is counted",
  nearbyNote:
    "Nearby average counts the pins closest to your address more: your pin and the first ring around it count 3 times, the second ring twice, the rings farther out once. A pin where a business is not in the top 20 counts as 21. Hover a square to see that pin's rank.",
  center: "your address",
  outPin: "{n}+",
  othersNone: "No other business showed up in the top {n} at these pins",
  run: "Run the grid",
  running: "Searching Google Maps at each pin…",
  balance: "Balance: {balance} credits",
  done: "Grid ready",
  repeated: "This grid already ran",
  errBalance: "Not enough credits: this grid costs {requested} and the balance is {balance}.",
  errNoAccess: "The Maps lookup is not set up on this server yet",
  errApi: "Google Maps did not answer at every pin. The credits were returned. Try again.",
  errDropped: "The connection dropped before the grid finished. If the grid does not show up here, the credits come back on their own within two hours.",
  errNotFound: "Google did not find this profile. The credits were returned.",
  errOtherProfile: "Google returned another business for this profile. The credits were returned.",
  errNoLocation: "Google has no map location for this profile. The credits were returned.",
  errInvalid: "Type a keyword and pick a grid size",
  errNoProfile: "Connect a Google profile first",
  errBusy: "This grid is already running. Wait for it to finish.",
  topUp: "See plans and prices",
  noProfile: "Connect your Google profile to search Google Maps for real",
  connect: "Connect a profile",
  noScan: "No grid for {name} yet",
  earlier: "Earlier grids",
  earlierItem: "{keyword} · {n}×{n} · nearby average {average}",
  levelTitle: "Reading level",
  planAria: "Map around {name} with the {n} planned pins",
  planFromAddress: "Approximate position from the address. The first reading uses the exact pin from Google Maps.",
  planFromCity: "Approximate position: the center of {city}. The first reading uses the exact pin from Google Maps.",
  planCoverage: "{total} pins, {step} km apart, across a {span} km × {span} km square around the business.",
  planNoMap: "There is no map position for this business yet. The map appears after the first reading.",
  readingPins: "“{keyword}” at {total} pins, {step} km apart, searched {date}",
  earlierPins: "{keyword} · {total} pins, {step} km apart · nearby average {average}",
  spacing: "Spacing",
  spacingValue: "{km} km",
  pinsOn: "Tap a pin to leave it out. {on} of {total} pins on.",
  pinsKeys: "Arrow keys move between pins. Enter or Space switches a pin on or off. The business pin is always measured.",
  pinLabel: "Pin {where}, {state}",
  pinNorth: "{n} north",
  pinSouth: "{n} south",
  pinEast: "{n} east",
  pinWest: "{n} west",
  pinOn: "on",
  pinOff: "off",
  addRing: "Add a ring",
  ringAdded: "New pins start off. Tap the ones you want.",
  reset: "Reset",
  runPins: "Run the grid on {n} pins",
  runPin: "Run the grid on 1 pin",
  runAgain: "Run again",
  nextTitle: "Plan the next grid",
  nextLede: "The map shows where the next grid searches. Switch pins off or on before you run it.",
  metricArp: "ARP",
  metricArpHint: "Average rank at the pins where you show up in the top {depth}",
  metricArpNone: "Not in the top {depth} at any pin",
  metricAtrp: "ATRP",
  metricAtrpHint: "Average rank at every pin. A pin where you are not in the top {depth} counts as {miss}.",
  metricSolv: "SoLV",
  metricSolvHint: "Share of local voice: pins where you are in the top 3",
  colArp: "ARP",
  colAtrp: "ATRP",
  colSolv: "SoLV",
  metricsTitle: "What ARP, ATRP and SoLV mean",
  metricsNote: "ARP is the average rank at the pins where the business shows up in the top {depth}. ATRP is the average rank at every pin, with a pin outside the top {depth} counted as {miss}. SoLV, share of local voice, is the share of pins where the business is in the top 3.",
  gridCenterPin: "grid centre",
  centerMovedNote: "Grid centred {km} km from the business",
  businessPin: "Your business",
  centerTitle: "Grid centre",
  centerOnBusiness: "The grid is centred on the business.",
  centerMoved: "The grid centre is {km} km from the business.",
  centerSearch: "Address or latitude, longitude",
  centerFind: "Move the centre here",
  centerFinding: "Looking up the address…",
  centerReset: "Back to the business",
  centerHint: "Drag the centre pin on the map, or type an address or coordinates. The centre must stay within {km} km of the business. The price does not change.",
  centerNotFound: "That address was not found. Try latitude, longitude, for example -25.51, -54.58.",
  centerTooFar: "That point is more than {km} km from the business. Pick a closer one.",
  centerPinLabel: "Grid centre: drag it or use the arrow keys to move the grid",
  planCoverageCenter: "{total} pins, {step} km apart, across a {span} km × {span} km square around the grid centre.",
  metricNone: "–",
  errCenterFar: "The grid centre is more than {km} km from the business. Move it closer. The credits were returned.",
  addCredits: "Add credits",
};

export type GridTexts = typeof GRID_TEXTS_EN;

const VISIBLE_ROWS = 10;

function fill(model: string, values: Record<string, string | number>) {
  return Object.entries(values).reduce((text, [key, value]) => text.replaceAll(`{${key}}`, String(value)), model);
}

function pointLabel(point: PointView, texts: GridTexts, depth: number, moved = false) {
  const where = fill(texts.row, { row: point.row + 1, col: point.column + 1 });
  const here = point.center ? ` (${moved ? texts.gridCenterPin : texts.center})` : "";
  if (point.rank === null) return `${where}${here}, ${fill(texts.outside, { n: depth })}`;
  return `${where}${here}, ${fill(texts.rank, { n: point.rank })}`;
}

const BANDS: readonly RankBand[] = ["topo", "meio", "fundo", "fora"];

function Arrow() {
  return (
    <svg className="gr-arrow" width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
      <path d="M3 4.5l3 3 3-3" fill="none" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

export function GridEmpty({
  texts = GRID_TEXTS_EN,
  lang = "en",
  aviso,
  business,
}: {
  texts?: GridTexts;
  lang?: string;
  aviso: ReactNode;
  business?: ReactNode;
}) {
  return (
    <div className="oml-page gr" lang={lang}>
      <PageHeader title={texts.title} />
      {business}
      {aviso}
    </div>
  );
}

function WhoTable({
  rows,
  offset,
  vista,
  texts,
  lang,
  label,
}: {
  rows: readonly WhoRow[];
  offset: ReadonlyMap<string, number>;
  vista: VistaGrade;
  texts: GridTexts;
  lang: string;
  label?: string;
}) {
  const um = new Intl.NumberFormat(lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const total = vista.resumo.total;
  const dense = vista.tamanho >= 11;
  const depth = LEVEL_DEPTH[vista.level];
  return (
    <div className="oml-t-scroll">
      <table className="oml-t oml-t-fixed oml-t-min-m oml-t-rowhead oml-t-open gr-table" aria-label={label} aria-labelledby={label ? undefined : "gr-quem-titulo"}>
        <thead>
          <tr>
            <th scope="col" className="gr-c-pos">
              #
            </th>
            <th scope="col">{texts.colBusiness}</th>
            <th scope="col" className="gr-c-pins">
              {texts.colPins}
            </th>
            <th scope="col" className="oml-t-num gr-c-num">
              {texts.colNearby}
            </th>
            <th scope="col" className="oml-t-num gr-c-metric">
              {texts.colArp}
            </th>
            <th scope="col" className="oml-t-num gr-c-metric">
              {texts.colAtrp}
            </th>
            <th scope="col" className="oml-t-num gr-c-num">
              {texts.colSolv}
            </th>
            <th scope="col" className="oml-t-num gr-c-num">
              {texts.colFound}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.chave} data-you={row.voce ? "" : undefined}>
              <td className="oml-mono gr-c-pos">{offset.get(row.chave)}</td>
              <th scope="row">
                {row.nome} {row.voce ? <span className="oml-tag gr-you">{texts.you}</span> : null}
                {row.categoria ? <span className="oml-s gr-muted"> · {row.categoria}</span> : null}
              </th>
              <td className="gr-c-pins">
                <span
                  className="gr-mini"
                  role="img"
                  data-dense={dense ? "true" : "false"}
                  aria-label={fill(texts.pinsAria, { n: total, name: row.nome })}
                  style={{ gridTemplateColumns: `repeat(${vista.tamanho}, var(--gr-mini))` }}
                >
                  {row.bands.map(({ band, rotulo }) => (
                    <span
                      key={`${rotulo.row}-${rotulo.column}`}
                      data-band={RANK_BAND_ATTR[band]}
                      data-center={rotulo.center ? "true" : undefined}
                      title={pointLabel(rotulo, texts, depth, vista.centerKm !== null)}
                      style={{ gridRow: rotulo.row + 1, gridColumn: rotulo.column + 1 }}
                    />
                  ))}
                </span>
              </td>
              <td className="oml-mono oml-t-num gr-c-highlight">{um.format(row.resumo.nearbyAverage)}</td>
              <td className="oml-mono oml-t-num">{row.metrics.arp === null ? texts.metricNone : um.format(row.metrics.arp)}</td>
              <td className="oml-mono oml-t-num">{um.format(row.metrics.atrp)}</td>
              <td className="oml-mono oml-t-num">
                {row.resumo.noTopo3}
                <span className="gr-muted">/{total}</span> <span className="gr-pct">{row.resumo.top3Percent}%</span>
              </td>
              <td className="oml-mono oml-t-num">
                {row.resumo.found}
                <span className="gr-muted">/{total}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function GridScreen({
  vista,
  texts = GRID_TEXTS_EN,
  lang = "en",
  form,
  aviso,
  previous,
  tracking,
  share,
  business,
  next,
}: {
  vista: VistaGrade;
  texts?: GridTexts;
  lang?: string;
  form?: ReactNode;
  aviso?: ReactNode;
  previous?: ReactNode;
  tracking?: ReactNode;
  share?: ReactNode;
  business?: ReactNode;
  next?: ReactNode;
}) {
  const { mosaic, resumo, metrics } = vista;
  const moved = vista.centerKm !== null;
  const um = new Intl.NumberFormat(lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const total = resumo.total;
  const bandLabel: Record<RankBand, string> = { topo: texts.top, meio: texts.mid, fundo: texts.low, fora: texts.out };
  const step1 = new Intl.NumberFormat(lang, { maximumFractionDigits: 1 });
  const step = step1.format(vista.spacingKm);
  const textSize = fill(texts.sizeValue, { n: vista.tamanho, step });
  const dense = vista.tamanho >= 11;
  const sample = vista.fonte === "exemplo";
  const depth = LEVEL_DEPTH[vista.level];
  const levelLabel = vista.level === "ultra" ? texts.levelUltra : vista.level === "premium" ? texts.levelPremium : null;
  const readingValues = { keyword: vista.palavra, n: vista.tamanho, date: "" };
  const others = vista.quem.filter((row) => !row.voce).length;
  const data = vista.lidaEm ? dateFormatter(lang, { dateStyle: "medium", timeStyle: "short" }).format(vista.lidaEm) : "";
  const order = new Map(vista.quem.map((row, i) => [row.chave, i + 1]));
  const first = vista.quem.filter((row, i) => i < VISIBLE_ROWS || row.voce);
  const rest = vista.quem.filter((row, i) => i >= VISIBLE_ROWS && !row.voce);

  return (
    <div className="oml-page gr" lang={lang}>
      <PageHeader
        className="oml-head-top"
        title={texts.title}
        lede={
          <span className="gr-about">
            {sample
              ? `${vista.nome} · ${vista.palavra} · ${texts.note}`
              : vista.custom
                ? [fill(texts.readingPins, { keyword: vista.palavra, total, step, date: data }), levelLabel].filter(Boolean).join(" · ")
                : levelLabel
                  ? fill(texts.readingLevel, { ...readingValues, date: data, level: levelLabel })
                  : fill(texts.reading, { ...readingValues, date: data })}
          </span>
        }
      >
        {form ?? (
          <form className="gr-form" method="get" action="/app/grid">
            <label className="oml-lb gr-field gr-field--keyword">
              {texts.keyword}
              <input className="oml-in" name="q" defaultValue={vista.palavra} maxLength={80} autoComplete="off" />
            </label>
            <input type="hidden" name="n" value={vista.tamanho} />
            <div className="oml-lb gr-field">
              <span aria-hidden="true">{texts.size}</span>
              <details className="gr-menu">
                <summary className="oml-in gr-choice" aria-label={`${texts.size}: ${textSize}`}>
                  <span>{textSize}</span>
                  <Arrow />
                </summary>
                <nav className="oml-tile gr-menu-list" aria-label={texts.size}>
                  {oddSizes().map((n) => (
                    <a key={n} className="gr-menu-item" href={`/app/grid?n=${n}&q=${encodeURIComponent(vista.palavra)}`} aria-current={n === vista.tamanho ? "true" : undefined}>
                      {n}×{n}
                    </a>
                  ))}
                </nav>
              </details>
            </div>
            <div className="oml-row">
              <button className="oml-btn" type="submit">
                {texts.show}
              </button>
              <p className="oml-s gr-cost">
                <span className="gr-sr">{texts.cost}: </span>
                {fill(texts.credits, { n: vista.creditos })}
              </p>
            </div>
          </form>
        )}
      </PageHeader>

      {business}
      {aviso}

      <div className="gr-body">
        <section className="gr-map-frame" aria-label={texts.aria}>
          <div className="gr-map" data-dense={dense ? "true" : "false"} style={{ aspectRatio: `${mosaic.width} / ${mosaic.height}` }}>
            <div
              className="gr-tiles"
              aria-hidden="true"
              style={{
                gridTemplateColumns: `repeat(${mosaic.columns}, 1fr)`,
                gridTemplateRows: `repeat(${mosaic.linhas}, 1fr)`,
              }}
            >
              {mosaic.tiles.map((tile) => (
                <img key={`${tile.x}-${tile.y}`} alt="" src={tile.url} width={256} height={256} />
              ))}
            </div>
            {vista.pontos.map((point) => (
              <span
                key={`${point.row}-${point.column}`}
                className="cx-grid-dot"
                role="img"
                data-band={RANK_BAND_ATTR[point.band]}
                data-center={point.center ? "true" : undefined}
                style={{ left: `${point.left}%`, top: `${point.topo}%` }}
                aria-label={pointLabel(point, texts, depth, moved)}
                title={pointLabel(point, texts, depth, moved)}
              >
                {point.rank ?? fill(texts.outPin, { n: depth })}
              </span>
            ))}
            {vista.businessSlot ? (
              <span className="gr-plan-pin" role="img" aria-label={texts.businessPin} data-grid="business-pin" style={{ left: `${vista.businessSlot.left}%`, top: `${vista.businessSlot.topo}%` }}>
                <BusinessPin />
              </span>
            ) : null}
          </div>
          {vista.centerKm !== null ? (
            <p className="oml-s" data-grid="center-note">
              {fill(texts.centerMovedNote, { km: step1.format(vista.centerKm) })}
            </p>
          ) : null}
          <p className="oml-s">
            {texts.mapCredit} <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>
          </p>
        </section>

        <aside className="gr-side">
          <section className="oml-card oml-flush gr-summary" aria-label={texts.summary}>
            <div className="gr-number gr-number-hero" data-grid="top3-share">
              <div className="oml-tile-head">
                <span className="oml-s gr-hero-label">{texts.metricSolv}</span>
                <span className="oml-tile-icon gr-hero-icon" aria-hidden="true">
                  <Target size={15} strokeWidth={1.85} />
                </span>
              </div>
              <span className="oml-num gr-hero-value">{metrics.solv}%</span>
              <span className="oml-s gr-hero-count">{fill(texts.top3Count, { top3: resumo.noTopo3, total })}</span>
              <span className="oml-hint">{texts.metricSolvHint}</span>
            </div>
            <div className="gr-number-line">
              <span className="oml-s gr-number-label">{texts.colNearby}</span>
              <span className="oml-num gr-number-value">{um.format(resumo.nearbyAverage)}</span>
            </div>
            <div className="gr-number-pair">
              <div className="gr-number" data-grid="metric-arp">
                <span className="oml-s gr-number-label">{texts.metricArp}</span>
                <span className="oml-num gr-number-value">{metrics.arp === null ? texts.metricNone : um.format(metrics.arp)}</span>
                <span className="oml-hint">{fill(metrics.arp === null ? texts.metricArpNone : texts.metricArpHint, { depth })}</span>
              </div>
              <div className="gr-number" data-grid="metric-atrp">
                <span className="oml-s gr-number-label">{texts.metricAtrp}</span>
                <span className="oml-num gr-number-value">{um.format(metrics.atrp)}</span>
                <span className="oml-hint">{fill(texts.metricAtrpHint, { depth, miss: metrics.missRank })}</span>
              </div>
            </div>
            <div className="gr-band-block">
              <div className="gr-band-bar" aria-hidden="true">
                {total > 0
                  ? BANDS.filter((f) => resumo.bands[f] > 0).map((f) => (
                      <span key={f} className="gr-band-seg" data-band={RANK_BAND_ATTR[f]} style={{ flexGrow: resumo.bands[f] }} />
                    ))
                  : null}
              </div>
              <ul className="gr-bands" aria-label={texts.bands}>
                {BANDS.map((f) => (
                  <li key={f} data-band={RANK_BAND_ATTR[f]}>
                    <span>{bandLabel[f]}</span>
                    <span className="oml-mono gr-band-count">{resumo.bands[f]}</span>
                  </li>
                ))}
              </ul>
            </div>
          </section>
          {share}
          {previous}
        </aside>
      </div>

      <section className="oml-card" aria-labelledby="gr-quem-titulo">
        <div className="gr-who-head">
          <h2 id="gr-quem-titulo" className="oml-h2 oml-section-title">
            <span className="oml-section-icon" aria-hidden="true">
              <Users size={15} strokeWidth={1.85} />
            </span>
            <span>{texts.whoTitle}</span>
          </h2>
          <p className="oml-s">{fill(texts.whoLede, { n: total })}</p>
        </div>
        <WhoTable rows={first} offset={order} vista={vista} texts={texts} lang={lang} />
        {rest.length > 0 ? (
          <details className="oml-fold oml-fold-line">
            <summary>{fill(texts.whoMore, { n: rest.length })}</summary>
            <WhoTable rows={rest} offset={order} vista={vista} texts={texts} lang={lang} label={texts.whoRest} />
          </details>
        ) : null}
        {others === 0 ? <p className="oml-s">{sample ? texts.othersEmpty : fill(texts.othersNone, { n: depth })}</p> : null}
        <details className="oml-fold oml-fold-line">
          <summary>{texts.nearbyTitle}</summary>
          <p className="oml-s gr-width">{texts.nearbyNote}</p>
        </details>
        <details className="oml-fold oml-fold-line" data-grid="metrics-note">
          <summary>{texts.metricsTitle}</summary>
          <p className="oml-s gr-width">{fill(texts.metricsNote, { depth, miss: metrics.missRank })}</p>
        </details>
      </section>

      {next}
      {tracking}
    </div>
  );
}
