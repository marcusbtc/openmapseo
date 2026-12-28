import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";

import { isBillingOn } from "@/platform/credits/mode";
import { spendsCredits } from "@/features/gbp/balance";
import type { Translate } from "@/features/health/types";
import { HostedMovementsNote } from "@/features/hosted/credits";
import { LocalTime } from "@/ui/app/local-time";
import { PageHeader } from "@/ui/app/page-header";
import { TableScroll } from "@/ui/app/table-scroll";

import { CREDIT_PAGE_SIZE, MOVEMENT_TYPES, type CreditFilter } from "./model";
import { listCreditMovements } from "./store";
import { ZoneInput, ZoneLink } from "./zone";

import "./credit-history.css";

export const CREDITS_PATH = "/app/credits";

function creditsHref(filter: Pick<CreditFilter, "type" | "month" | "timeZone">, page = 1, path = CREDITS_PATH): string {
  const q = new URLSearchParams();
  if (filter.type) q.set("type", filter.type);
  if (filter.month) q.set("month", filter.month);
  if (page > 1) q.set("page", String(page));
  if ((filter.type || filter.month || page > 1) && filter.timeZone) q.set("tz", filter.timeZone);
  const text = q.toString();
  return text ? `${path}?${text}` : path;
}

function monthLabel(month: string, locale: string): string {
  const [year, m] = month.split("-").map(Number) as [number, number];
  const text = new Intl.DateTimeFormat(locale, { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(year, m - 1, 15)));
  return text.charAt(0).toLocaleUpperCase(locale) + text.slice(1);
}

function NoLocalCredits({ text }: { text: string }) {
  return spendsCredits() ? <HostedMovementsNote /> : <p className="oml-notice">{text}</p>;
}

export async function CreditHistoryScreen({ accountId, filter }: { accountId: string; filter: CreditFilter }) {
  const [tt, locale] = await Promise.all([getTranslations("app.credits"), getLocale()]);
  const t = tt as unknown as Translate;
  const data = await listCreditMovements(accountId, { type: filter.type, month: filter.month, timeZone: filter.timeZone, offset: (filter.page - 1) * CREDIT_PAGE_SIZE, limit: CREDIT_PAGE_SIZE });
  const pages = Math.max(1, Math.ceil(data.total / CREDIT_PAGE_SIZE));
  const page = Math.min(filter.page, pages);
  const billing = isBillingOn();
  const anyFilter = Boolean(filter.type || filter.month);
  const signed = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n).toLocaleString(locale)}`;
  const csvHref = creditsHref({ type: filter.type, month: filter.month, timeZone: "" }, 1, `${CREDITS_PATH}/csv`);

  return (
    <>
      <PageHeader title={t("title")} lede={t("lede")}>
        {billing ? (
          <Link className="oml-btn" href="/app/purchase">
            {t("buy")}
          </Link>
        ) : null}
      </PageHeader>
      {billing ? (
        <section className="oml-card oml-compact ch-balance" aria-label={t("balance")}>
          <p className="oml-s">{t("balance")}</p>
          <p className="oml-num" data-credit-balance="">
            {t("balanceValue", { n: data.balance })}
          </p>
        </section>
      ) : (
        <NoLocalCredits text={t("free")} />
      )}
      <form className="oml-card ch-filters" method="get" action={CREDITS_PATH} aria-label={t("filtersLabel")}>
        <ZoneInput />
        <label className="oml-lb">
          {t("typeLabel")}
          <select className="oml-in" name="type" defaultValue={filter.type ?? ""}>
            <option value="">{t("allTypes")}</option>
            {MOVEMENT_TYPES.map((type) => (
              <option key={type} value={type}>
                {t(`type.${type}`)}
              </option>
            ))}
          </select>
        </label>
        <label className="oml-lb">
          {t("monthLabel")}
          <select className="oml-in" name="month" defaultValue={filter.month ?? ""}>
            <option value="">{t("allMonths")}</option>
            {data.months.map((month) => (
              <option key={month} value={month}>
                {monthLabel(month, locale)}
              </option>
            ))}
          </select>
        </label>
        <div className="oml-row ch-actions">
          <button className="oml-btn2" type="submit">
            {t("apply")}
          </button>
          {anyFilter ? (
            <Link className="oml-btn3" href={CREDITS_PATH}>
              {t("clear")}
            </Link>
          ) : null}
          <ZoneLink className="oml-btn3" href={csvHref}>
            {t("csv")}
          </ZoneLink>
        </div>
      </form>
      {data.total === 0 ? (
        <section className="oml-empty" data-empty={anyFilter ? "filter" : "none"}>
          <p className="oml-p">{anyFilter ? t("emptyFilter") : t("empty")}</p>
          {anyFilter ? (
            <Link className="oml-btn2 oml-sm" href={CREDITS_PATH}>
              {t("clear")}
            </Link>
          ) : null}
        </section>
      ) : (
        <section className="oml-card" aria-labelledby="ch-table">
          <div className="oml-row oml-sp">
            <h2 id="ch-table" className="oml-h3">
              {t("tableLabel")}
            </h2>
            <span className="oml-s">{t("total", { n: data.total })}</span>
          </div>
          <TableScroll labelledBy="ch-table">
            <table className="oml-t oml-t-stack oml-t-open">
              <thead>
                <tr>
                  <th scope="col">{t("colDate")}</th>
                  <th scope="col">{t("colType")}</th>
                  <th scope="col">{t("colWhat")}</th>
                  <th scope="col">{t("colProfile")}</th>
                  <th scope="col" className="oml-t-num">
                    {t("colCredits")}
                  </th>
                  <th scope="col" className="oml-t-num">
                    {t("colBalance")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.movements.map((m) => (
                  <tr key={m.id} data-movement-type={m.type}>
                    <td data-label={t("colDate")}>
                      <LocalTime iso={m.at.toISOString()} />
                    </td>
                    <td data-label={t("colType")}>{t(`type.${m.type}`)}</td>
                    <td data-label={t("colWhat")}>{t(`item.${m.label}`)}</td>
                    <td data-label={t("colProfile")}>{m.profile?.name || t("noProfile")}</td>
                    <td data-label={t("colCredits")} className={`oml-t-num ${m.credits > 0 ? "oml-ok" : ""}`}>
                      {signed(m.credits)}
                    </td>
                    <td data-label={t("colBalance")} className="oml-t-num">
                      {m.balanceAfter.toLocaleString(locale)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroll>
          {pages > 1 ? (
            <nav className="oml-row oml-sp" aria-label={t("pagesLabel")}>
              {page > 1 ? (
                <Link className="oml-btn3 oml-sm" href={creditsHref(filter, page - 1)}>
                  {t("prev")}
                </Link>
              ) : (
                <span />
              )}
              <span className="oml-s">{t("pageInfo", { page, pages })}</span>
              {page < pages ? (
                <Link className="oml-btn3 oml-sm" href={creditsHref(filter, page + 1)}>
                  {t("next")}
                </Link>
              ) : (
                <span />
              )}
            </nav>
          ) : null}
        </section>
      )}
    </>
  );
}
