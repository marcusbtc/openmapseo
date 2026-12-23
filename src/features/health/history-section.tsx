import "server-only";

import type { ReactNode } from "react";

import { chartReadings, compareOptions, openView, readingHistory, shownReading, type HealthQuery, type OpenView } from "./history";
import type { ChartPoint } from "./history-chart";
import { healthHref, pageParam, type StoredReading } from "./history-model";
import { ReadingHistory, type Address } from "./history-view";
import { dateTime, day, readingDay } from "./screen";
import type { Translate } from "./types";

export type PastReadings = { view: OpenView; shown: StoredReading | null; latestId: string | null; points: ChartPoint[]; latestHref: string; history: ReactNode };

export async function pastReadings({
  accountId,
  profileId,
  address,
  query,
  t,
  locale,
}: {
  accountId: string;
  profileId: string;
  address: Address;
  query: HealthQuery & { page?: string | string[] };
  t: Translate;
  locale: string;
}): Promise<PastReadings> {
  const [readings, history, options, shown] = await Promise.all([
    chartReadings(accountId, profileId),
    readingHistory(accountId, profileId, pageParam(query.page)),
    compareOptions(accountId, profileId),
    shownReading(accountId, profileId),
  ]);
  const latestId = readings.at(-1)?.id ?? null;
  const shownId = shown?.id ?? null;
  const view = await openView(accountId, profileId, query, shownId);
  const openId = view.kind === "reading" ? view.reading.id : view.kind === "latest" ? shownId : null;
  const hrefOf = (id: string) => (id === shownId ? healthHref(address) : healthHref({ ...address, reading: id }));
  const latestHref = latestId ? hrefOf(latestId) : healthHref(address);
  const points = readings.map(
    (r): ChartPoint => ({ key: r.id, at: r.readAt.getTime(), score: r.score, label: day(readingDay(r.readAt), locale), title: dateTime(r.readAt, locale), href: hrefOf(r.id), current: r.id === openId }),
  );
  const compare = view.kind === "compare" ? { from: view.comparison.from.id, to: view.comparison.to.id } : undefined;
  const section =
    history.total > 0 && latestId ? <ReadingHistory history={history} options={options} address={address} openId={openId} latestId={latestId} shownId={shownId} compare={compare} t={t} locale={locale} /> : null;
  return { view, shown, latestId, points, latestHref, history: section };
}
