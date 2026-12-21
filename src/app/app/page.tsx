import type { Metadata } from "next";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";

import type { Translate } from "@/features/health/types";
import { screenTitle } from "@/demo/health";

import { getAppSession } from "@/platform/auth/app-session";
import { context } from "@/platform/app-context";
import { readHome } from "@/features/home/data";
import { GetStarted } from "@/features/home/get-started";
import { HealthCard } from "@/features/home/health-card";
import { aggregateHealth, readOrder, buildWaits, sortProfiles, type Order } from "@/features/home/model";
import { ProfileCard } from "@/features/home/profile-card";
import { Focus, Phone, WaitRow } from "@/features/home/waits";
import { PageHeader } from "@/ui/app/page-header";
import "@/features/home/home.css";
import { capitalizeFirst, dateFormatter } from "@/platform/i18n/dates";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("home")) } };
}

export const dynamic = "force-dynamic";

type Search = { perfil?: string | string[]; ordem?: string | string[] };

export default async function HomePage({ searchParams }: { searchParams: Promise<Search> }) {
  const c = await context();
  if (!c) return null;
  const [sp, s, tt, th, locale] = await Promise.all([searchParams, getAppSession(), getTranslations("app.home"), getTranslations("app.health"), getLocale()]);
  const t = tt as unknown as Translate;
  const itemName = (id: string) => (th as unknown as Translate)(`item.${id}`);
  const data = await readHome(c.accountId);

  if (!data.perfis.length) return <GetStarted t={t} dados={data} hasAccount={!!c.accountId} admin={s.admin} />;

  const id = typeof sp.perfil === "string" ? sp.perfil : null;
  const um = data.perfis.find((p) => p.id === id) ?? null;
  const scope = um ? [um] : data.perfis;
  const order = readOrder(sp.ordem);
  const waits = buildWaits({ perfis: scope, comGoogle: data.comGoogle, saldo: data.saldo });
  const health = aggregateHealth(scope);
  const favorite = data.perfis.find((p) => p.favorite) ?? data.perfis[0];

  const relative = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  const howLongAgo = (d: Date) => {
    const min = Math.round((d.getTime() - data.agora.getTime()) / 60_000);
    if (Math.abs(min) < 60) return relative.format(min, "minute");
    if (Math.abs(min) < 60 * 24) return relative.format(Math.round(min / 60), "hour");
    return relative.format(Math.round(min / (60 * 24)), "day");
  };
  const today = capitalizeFirst(dateFormatter(locale, { weekday: "long", day: "numeric", month: "long" }).format(data.agora), locale);
  const num = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  const profilesWithWait = new Set(waits.flatMap((e) => ("perfil" in e ? [e.perfil] : []))).size;
  const orderLink = (o: Order) => {
    const q = new URLSearchParams();
    if (um) q.set("perfil", um.id);
    if (o !== "precisa") q.set("ordem", o);
    const qs = q.toString();
    return qs ? `/app?${qs}` : "/app";
  };

  return (
    <div className="oml-page in-home">
      <PageHeader
        className="in-top"
        actionsClassName="in-top-actions"
        title={today}
        lede={waits.length ? t("ledeWaiting", { n: waits.length, p: Math.max(1, profilesWithWait) }) : t("ledeClear")}
      >
        {data.perfis.length > 1 ? (
          <nav className="oml-seg" aria-label={t("viewLabel")}>
            <Link href="/app" aria-current={um ? undefined : "page"}>
              {t("viewAll", { n: data.perfis.length })}
            </Link>
            <Link href={`/app?perfil=${encodeURIComponent((um ?? favorite).id)}`} aria-current={um ? "page" : undefined}>
              {um ? um.nome : t("viewOne")}
            </Link>
          </nav>
        ) : null}
        <Link className="oml-btn2" href="/app/grid">
          {t("scan")}
        </Link>
      </PageHeader>
      <Phone t={t} itemName={itemName} waits={waits} prontos={health ? health.prontos : null} total={health ? health.total : null} />

      <div className="in-pair">
        <Focus t={t} espera={waits[0] ?? null} itemName={itemName} />
        <HealthCard t={t} health={health} itemName={itemName} />
      </div>

      <section aria-labelledby="in-perfis" className="oml-col in-profiles">
        <div className="oml-row oml-sp in-bottom">
          <div className="oml-col in-tight">
            <h2 id="in-perfis" className="oml-h2 in-h2-large">
              {t("profilesTitle")}
            </h2>
            <p className="oml-s">{t("profilesSub")}</p>
          </div>
          <div className="oml-row">
            {data.perfis.length > 1 ? (
              <nav className="oml-seg" aria-label={t("sortLabel")}>
                {(["precisa", "saude", "nome"] as const).map((o) => (
                  <Link key={o} href={orderLink(o)} aria-current={order === o ? "page" : undefined}>
                    {t(`sort.${o}`)}
                  </Link>
                ))}
              </nav>
            ) : null}
            <Link className="oml-btn2 oml-sm" href="/app/profile">
              {t("connect")}
            </Link>
          </div>
        </div>
        <div className="in-cards">
          {sortProfiles(data.perfis, order, locale).map((p) => (
            <ProfileCard key={p.id} p={p} t={t} num={num} howLongAgo={howLongAgo} atual={um?.id === p.id} />
          ))}
        </div>
      </section>

      <div className="in-pair in-pair-top">
        <section aria-labelledby="in-espera" className="oml-card in-waiting">
          <div className="oml-row oml-sp">
            <h2 id="in-espera" className="oml-h2">
              {t("waitingTitle")}
            </h2>
            {waits.length ? <span className="oml-s oml-mono">{t("waitingCount", { n: waits.length })}</span> : null}
          </div>
          {waits.length ? (
            <ul className="in-list">
              {waits.slice(0, 6).map((e, i) => (
                <WaitRow key={i} e={e} t={t} itemName={itemName} />
              ))}
            </ul>
          ) : (
            <p className="oml-p">{t("waitingEmpty")}</p>
          )}
          <div className="oml-row in-extras">
            <Link className="oml-btn3 oml-sm" href="/app/pre-analysis">
              {t("read")}
            </Link>
          </div>
        </section>

      </div>
    </div>
  );
}
