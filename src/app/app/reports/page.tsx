import { CalendarClock, Eye, FileBarChart2, Send } from "lucide-react";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";

import { BuildAll, ReportClient, type ClientView } from "@/features/reports/client-report";
import { EmptyCard } from "@/features/reports/parts";
import { context } from "@/platform/app-context";
import { emailReady } from "@/platform/email";
import { db } from "@/platform/db/db";
import { screenTitle } from "@/demo/health";
import { isLanguage, periodBounds, monthName, periodOf, type ReportLanguage } from "@/features/reports/report-period";
import { reportLinks } from "@/features/reports/monthly-store";
import { accountProfiles } from "@/features/reports/profile";
import { requireUser } from "@/platform/auth/session";
import Link from "@/ui/app/link";
import { PageHeader } from "@/ui/app/page-header";

import "@/features/reports/reports.css";
import { dateFormatter } from "@/platform/i18n/dates";

export const dynamic = "force-dynamic";

const PARTS = [
  { id: "health", href: "/app/health" },
  { id: "grid", href: "/app/grid" },
  { id: "insights", href: "/app/insights" },
  { id: "reviews", href: "/app/reviews" },
  { id: "posts", href: "/app/posts" },
  { id: "aiOverview", href: "/app/ai-overview" },
  { id: "plan", href: null },
] as const;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("clientReports")) } };
}

export default async function ReportsPage() {
  const [user, t, locale] = await Promise.all([requireUser(), getTranslations("app.clientReports"), getLocale()]);
  const accountId = user.accountId;
  const clients = await accountProfiles(accountId);
  const ids = clients.map((c) => c.id);
  const now = new Date();
  const { inicio } = periodBounds(periodOf(now));

  const [agendas, reports, emailOn, session] = await Promise.all([
    db.reportSchedule.findMany({ where: { accountId, profileId: { in: ids } } }),
    db.clientReport.findMany({
      where: { accountId, profileId: { in: ids } },
      orderBy: [{ period: "desc" }, { updatedAt: "desc" }],
      select: { id: true, profileId: true, period: true, token: true, sentAt: true, sentTo: true, openedAt: true, opens: true, sendError: true, passwordHash: true },
      take: 500,
    }),
    emailReady().catch(() => false),
    context(),
  ]);

  const screenLanguage: ReportLanguage = isLanguage(locale) ? locale : "en";
  const n = (v: number) => v.toLocaleString(locale);
  const data = (d: Date) => dateFormatter(locale, { day: "numeric", month: "short", year: "numeric" }).format(d);

  const sentThisMonth = reports.filter((r) => r.sentAt && r.sentAt >= inicio);
  const openedThisMonth = sentThisMonth.filter((r) => r.openedAt);
  const activeOnes = agendas.filter((a) => a.active && a.emails);
  const withoutCron = !process.env.CRON_SECRET;

  const single = clients.length === 1;

  const views: ClientView[] = clients.map((c) => {
    const ag = agendas.find((a) => a.profileId === c.id);
    const ult = reports.find((r) => r.profileId === c.id);
    const links = ult ? reportLinks("", ult.token) : null;
    return {
      perfilId: c.id,
      nome: c.name,
      cidade: c.city?.trim() || null,
      defaultLanguage: screenLanguage,
      agenda: ag
        ? { emails: ag.emails, dia: ag.day, idioma: isLanguage(ag.language) ? ag.language : screenLanguage, active: ag.active && Boolean(ag.emails), next: data(ag.nextAt) }
        : null,
      last:
        ult && links
          ? {
              id: ult.id,
              mes: monthName(ult.period, screenLanguage),
              link: `${links.pagina}?v=app`,
              pdf: links.pdf,
              enviado: ult.sentAt ? data(ult.sentAt) : null,
              para: ult.sentTo,
              open: ult.openedAt ? data(ult.openedAt) : null,
              openings: ult.opens,
              erro: ult.sendError,
              locked: ult.passwordHash !== null,
            }
          : null,
    };
  });

  return (
    <div className="oml-page">
      <PageHeader title={t("title")} lede={emailOn ? t("lede") : t("ledeNoEmail")}>
        {clients.length > 1 ? <BuildAll language={screenLanguage} /> : null}
      </PageHeader>

      {!emailOn ? (
        <p className="oml-notice" data-tone="warn" role="note" data-email="off">
          <span>
            {t("emailOff")} {session?.admin ? <Link href="/app/settings">{t("setupEmailAction")}</Link> : null}
          </span>
        </p>
      ) : withoutCron ? (
        <p className="oml-notice" data-tone="warn" role="note">
          {t("setupCron")}
        </p>
      ) : null}

      {clients.length > 0 ? (
        <>
          <dl className="oml-card cx-report-stats">
            <div data-accent="true">
              <dt className="oml-s oml-tile-head">
                <span>{t("sentLabel")}</span>
                <span className="oml-tile-icon cx-report-stat-icon" aria-hidden="true">
                  <Send size={15} strokeWidth={1.85} />
                </span>
              </dt>
              <dd className="oml-num oml-num-phone-m cx-report-stat">{n(sentThisMonth.length)}</dd>
              <dd className="oml-s">{t("sentNote", { n: clients.length })}</dd>
            </div>
            <div>
              <dt className="oml-s oml-tile-head">
                <span>{t("openedLabel")}</span>
                <span className="oml-tile-icon cx-report-stat-icon" aria-hidden="true">
                  <Eye size={15} strokeWidth={1.85} />
                </span>
              </dt>
              <dd className="oml-num oml-num-phone-m cx-report-stat">{n(openedThisMonth.length)}</dd>
              <dd className="oml-s">{t("openedNoteOf", { n: sentThisMonth.length })}</dd>
            </div>
            <div>
              <dt className="oml-s oml-tile-head">
                <span>{t("scheduledLabel")}</span>
                <span className="oml-tile-icon cx-report-stat-icon" aria-hidden="true">
                  <CalendarClock size={15} strokeWidth={1.85} />
                </span>
              </dt>
              <dd className="oml-num oml-num-phone-m cx-report-stat">{n(activeOnes.length)}</dd>
              <dd className="oml-s">{t("scheduledNote", { n: clients.length })}</dd>
            </div>
          </dl>

          <section className="cx-report-clients" aria-labelledby="rel-clientes">
            <h2 id="rel-clientes" className="oml-h2 oml-section-title">
              <span className="oml-section-icon" aria-hidden="true">
                <FileBarChart2 size={15} strokeWidth={1.85} />
              </span>
              <span>{t("listTitle")}</span>
            </h2>
            <div className="oml-g2">
              {views.map((c) => (
                <ReportClient key={c.perfilId} c={c} main={single} emailOn={emailOn} />
              ))}
            </div>
          </section>
        </>
      ) : (
        <EmptyCard titulo={t("noClientsTitle")} texto={t("noClientsText")} acao={{ href: "/app/profile", rotulo: t("noClientsAction"), principal: true }} />
      )}

      <details className="oml-fold">
        <summary>{t("builderTitle")}</summary>
        <ul className="cx-report-list cx-report-parts">
          {PARTS.map((p) => (
            <li key={p.id}>{p.href ? <Link href={p.href}>{t(`parts.${p.id}`)}</Link> : t(`parts.${p.id}`)}</li>
          ))}
        </ul>
        <p className="oml-s">{t("builderNote")}</p>
      </details>
    </div>
  );
}
