import type { Metadata } from "next";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";

import { screenTitle } from "@/demo/health";
import { kitText } from "@/features/citation-tracker/model";
import { trackerState } from "@/features/citation-tracker/store";
import { AddDirectory, TrackerRows } from "@/features/citation-tracker/tracker";
import { CitationTabs } from "@/features/citation-tracker/tabs";
import { EmptyCard, CardTop } from "@/features/reports/parts";
import { can } from "@/features/team/roles";
import { currentScope } from "@/features/team/scope";
import { clientGuard } from "@/features/team/guard";
import { context } from "@/platform/app-context";
import { CopyButton } from "@/ui/app/copy-button";
import { PageHeader } from "@/ui/app/page-header";

import "@/features/reports/reports.css";
import "@/features/citation-tracker/tracker.css";

export const dynamic = "force-dynamic";

const WEEK = ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"];

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("citationBuilding")) } };
}

export default async function CitationBuildingPage() {
  const lockout = await clientGuard();
  if (lockout) return lockout;
  const c = await context();
  if (!c?.accountId) return null;
  const [t, scope, locale] = await Promise.all([getTranslations("app.citationTracker"), currentScope(), getLocale()]);
  const state = await trackerState(c.accountId);
  const header = (
    <PageHeader title={t("title")} lede={t("lede")}>
      <CitationTabs current="build" />
    </PageHeader>
  );
  if (!state) {
    return (
      <div className="oml-page">
        {header}
        <EmptyCard titulo={t("noProfileTitle")} texto={t("noProfileText")} acao={{ href: "/app/profile", rotulo: t("openProfile"), principal: true }} />
      </div>
    );
  }
  const canEdit = Boolean(scope && can(scope.papel, "escrever"));
  const weekday = new Intl.DateTimeFormat(locale, { weekday: "long", timeZone: "UTC" });
  const dayName = (code: string) => {
    const index = WEEK.indexOf(code);
    if (index < 0) return code;
    const name = weekday.format(new Date(Date.UTC(2024, 0, 1 + index)));
    return name.charAt(0).toLocaleUpperCase(locale) + name.slice(1);
  };
  const kit = { ...state.kit, hours: state.kit.hours.map((line) => line.replace(/^([A-Z]+) (\d{2}:\d{2})-(\d{2}:\d{2})$/, (_m, d: string, a: string, b: string) => `${dayName(d)} ${a}–${b}`)) };
  const { progress } = state;
  const labels = { name: t("name"), address: t("address"), phone: t("phone"), website: t("website"), categories: t("categories"), hours: t("hours"), description: t("description") };
  const fields: Array<{ key: keyof typeof labels; value: string | null }> = [
    { key: "name", value: kit.name },
    { key: "address", value: kit.address },
    { key: "phone", value: kit.phone },
    { key: "website", value: kit.website },
    { key: "categories", value: kit.categories.join(", ") || null },
    { key: "hours", value: kit.hours.join("\n") || null },
    { key: "description", value: kit.description },
  ];
  return (
    <div className="oml-page">
      {header}

      <section className="oml-card ct-kit" aria-labelledby="ct-kit">
        <CardTop id="ct-kit" titulo={t("kitTitle")} nivel={2}>
          <CopyButton text={kitText(kit, labels)} label={t("copyAll")} />
        </CardTop>
        <p className="oml-s">{t("kitText")}</p>
        <dl className="ct-kit-list">
          {fields.map((f) => (
            <div key={f.key} className="oml-col ct-kit-item">
              <dt className="oml-s">{labels[f.key]}</dt>
              <dd className="ct-kit-value">{f.value ?? <span className="oml-s">{t("missing")}</span>}</dd>
              {f.value ? <CopyButton text={f.value} label={t("copy")} /> : null}
            </div>
          ))}
        </dl>
        {!kit.description || !kit.hours.length ? <p className="oml-s">{t("fromGoogle")}</p> : null}
      </section>

      <section className="oml-card ct-progress" aria-labelledby="ct-progress">
        <CardTop id="ct-progress" titulo={t("progressTitle")} nivel={2}>
          <a className="oml-btn3 oml-sm" href="/app/citations/build/csv" download>
            {t("csv")}
          </a>
        </CardTop>
        <p className="oml-p">{t("progressLine", { live: progress.live, total: progress.total, submitted: progress.submitted, fix: progress.needsFix })}</p>
        <span className="oml-bar" role="img" aria-label={t("progressLabel", { percent: progress.percent })}>
          <i style={{ width: `${progress.percent}%` }} />
        </span>
        <p className="oml-s">
          <Link href="/app/citations">{t("napLink")}</Link>
        </p>
      </section>

      <section className="oml-card" aria-labelledby="ct-directories">
        <CardTop id="ct-directories" titulo={t("directoriesTitle")} nivel={2} />
        <TrackerRows profileId={state.profile.id} rows={state.rows.map((r) => ({ id: r.id, name: r.name, signupUrl: r.signupUrl, custom: r.custom, status: r.status, listingUrl: r.listingUrl, notes: r.notes, recheck: r.recheck, napCheck: r.napCheck }))} canEdit={canEdit} />
      </section>

      {canEdit ? (
        <section className="oml-card" aria-labelledby="ct-add">
          <CardTop id="ct-add" titulo={t("addTitle")} nivel={2} />
          <AddDirectory profileId={state.profile.id} />
        </section>
      ) : null}
    </div>
  );
}
