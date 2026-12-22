import type { Metadata } from "next";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";

import {
  Activity,
  AlertCircle,
  ArrowRight,
  Bell,
  ChevronRight,
  Coins,
  Compass,
  Crosshair,
  FileBarChart2,
  Grid3X3,
  MapPin,
  MessageSquare,
  Search,
  ShieldCheck,
  TrendingUp,
  Users,
} from "lucide-react";

import type { Translate } from "@/features/health/types";
import { screenTitle } from "@/demo/health";

import { getAppSession } from "@/platform/auth/app-session";
import { context } from "@/platform/app-context";
import { readHome, type HomeData } from "@/features/home/data";
import { Ring, Stars, Icon, MiniGrade } from "@/features/home/charts";
import {
  aggregateHealth,
  initials,
  readOrder,
  buildWaits,
  sortProfiles,
  type Wait,
  type Order,
  type HomeProfile,
  PRIORITY_ATTR,
} from "@/features/home/model";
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
  const [sp, s, tt, th, tl, tg, tp, locale] = await Promise.all([
    searchParams,
    getAppSession(),
    getTranslations("app.home"),
    getTranslations("app.health"),
    getTranslations("app.locais"),
    getTranslations("app.grid"),
    getTranslations("app.purchase"),
    getLocale(),
  ]);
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
  const graded = scope.flatMap((p) => (p.grade ? [p.grade] : []));
  const avgRank = graded.length ? graded.reduce((sum, g) => sum + g.avgRank, 0) / graded.length : null;
  const telemetry = {
    profiles: scope.length,
    read: scope.filter((p) => p.saude !== null).length,
    grids: graded.length,
    waiting: waits.length,
    credits: data.saldo,
  };
  const telemetryLabels = {
    profiles: tl("kpiLocations"),
    read: t("healthTitle"),
    grids: t("quickGrid"),
    waiting: t("waitingTitle"),
    credits: tp("section"),
  };
  const top3Label = tg("top3Share");

  const relative = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  const howLongAgo = (d: Date) => {
    const min = Math.round((d.getTime() - data.agora.getTime()) / 60_000);
    if (Math.abs(min) < 60) return relative.format(min, "minute");
    if (Math.abs(min) < 60 * 24) return relative.format(Math.round(min / 60), "hour");
    return relative.format(Math.round(min / (60 * 24)), "day");
  };
  const today = capitalizeFirst(dateFormatter(locale, { weekday: "long", day: "numeric", month: "long" }).format(data.agora), locale);
  const num = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  const intNum = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 });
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
          <Grid3X3 size={15} strokeWidth={1.75} aria-hidden="true" />
          {t("scan")}
        </Link>
      </PageHeader>
      <Phone
        t={t}
        itemName={itemName}
        waits={waits}
        avgRank={avgRank}
        num={num}
        prontos={health ? health.prontos : null}
        total={health ? health.total : null}
      />

      <div className="in-pair">
        <Focus t={t} espera={waits[0] ?? null} itemName={itemName} telemetry={telemetry} telemetryLabels={telemetryLabels} intNum={intNum} />
          <section className="oml-card in-health" aria-labelledby="in-saude-h">
            <div className="oml-row oml-sp">
              <h2 id="in-saude-h" className="oml-section-title in-health-title">
                <span className="oml-section-icon" aria-hidden="true">
                  <ShieldCheck size={15} strokeWidth={1.8} />
                </span>
                {t("healthTitle")}
              </h2>
              <span className="in-health-of">{health && health.lidos > 1 ? t("healthAvg", { n: health.lidos }) : t("healthOutOf")}</span>
            </div>
            <div className="in-ring-line">
              <div className="in-ring">
                <Ring valor={health?.nota ?? null} />
                <span className="in-ring-num">{health ? health.nota : "–"}</span>
              </div>
              <p className="in-health-text">
                {health
                  ? [
                      t("healthText", { ready: health.prontos, total: health.total }),
                      health.worstItems.length === 2
                        ? t("healthHeldTwo", { a: itemName(health.worstItems[0]), b: itemName(health.worstItems[1]) })
                        : health.worstItems.length === 1
                          ? t("healthHeldOne", { a: itemName(health.worstItems[0]) })
                          : t("healthAllGood"),
                    ].join(" ")
                  : t("healthEmpty")}
              </p>
            </div>
            {health ? (
              <div className="oml-col in-groups">
                {health.groups.map((g) => (
                  <div key={g.grupo} className="in-group">
                    <div className="oml-row oml-sp">
                      <span>{t(`group.${g.grupo}`)}</span>
                      <span className="in-group-num">{g.nota}</span>
                    </div>
                    <span className="in-rail">
                      <i style={{ width: `${g.nota}%` }} data-weak={g.nota < 70 ? "" : undefined} />
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <Link className="oml-btn2 oml-sm in-health-action" href="/app/health">
                {t("actRead")}
              </Link>
            )}
          </section>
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
            <ProfileCard key={p.id} p={p} t={t} top3Label={top3Label} num={num} howLongAgo={howLongAgo} atual={um?.id === p.id} />
          ))}
        </div>
      </section>

      <div className="in-pair in-pair-top">
        <section aria-labelledby="in-espera" className="oml-card in-waiting">
          <div className="oml-row oml-sp">
            <h2 id="in-espera" className="oml-h2 oml-section-title">
              <span className="oml-section-icon" aria-hidden="true">
                <Bell size={15} strokeWidth={1.8} />
              </span>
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
        <QuickTools t={t} />
      </div>
    </div>
  );
}

function Phone({
  t,
  itemName,
  waits,
  avgRank,
  num,
  prontos,
  total,
}: {
  t: Translate;
  itemName: (id: string) => string;
  waits: Wait[];
  avgRank: number | null;
  num: Intl.NumberFormat;
  prontos: number | null;
  total: number | null;
}) {
  return (
    <div className="in-phone">
      <div className="in-mob-kpis">
        <div className="oml-tile in-mob-kpi">
          <span className="in-mob-label">{t("avgRank")}</span>
          <span className="in-mob-num" data-empty={avgRank === null ? "" : undefined}>
            {avgRank === null ? "–" : num.format(avgRank)}
          </span>
        </div>
        <div className="oml-tile in-mob-kpi">
          <span className="in-mob-label">{t("fieldsReady")}</span>
          <span className="in-mob-num" data-empty={prontos === null ? "" : undefined}>
            {prontos === null ? "–" : prontos}
            {total !== null ? <span className="in-mob-of">/{total}</span> : null}
          </span>
        </div>
      </div>
      {waits.length ? (
        <ul className="oml-card in-mob-list" aria-label={t("waitingTitle")}>
          {waits.slice(0, 3).map((e, i) => {
            const x = waitText(e, t, itemName);
            return (
              <li key={i} className="in-mob-item">
                <span className="in-mob-dot" data-prio={PRIORITY_ATTR[e.priority]} aria-hidden="true" />
                <span className="in-mob-title">
                  {x.titulo}
                  {x.perfil ? <span className="in-mob-profile">{x.perfil}</span> : null}
                </span>
                <Link href={e.href} className="in-mob-action">
                  {x.acao}
                </Link>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}

function Focus({
  t,
  espera,
  itemName,
  telemetry,
  telemetryLabels,
  intNum,
}: {
  t: Translate;
  espera: Wait | null;
  itemName: (id: string) => string;
  telemetry: { profiles: number; read: number; grids: number; waiting: number; credits: number };
  telemetryLabels: { profiles: string; read: string; grids: string; waiting: string; credits: string };
  intNum: Intl.NumberFormat;
}) {
  let title = t("focusClear");
  let body = t("focusClearBody");
  let action = { href: "/app/grid", rotulo: t("scan") };
  if (espera?.tipo === "item") {
    title = t("focusItem", { item: itemName(espera.item), profile: espera.perfil, points: espera.pontos });
    body = t("focusItemBody");
    action = { href: espera.href, rotulo: t("actOpenHealth") };
  } else if (espera?.tipo === "ler") {
    title = t("focusRead", { profile: espera.perfil });
    body = t("focusReadBody");
    action = { href: espera.href, rotulo: t("actRead") };
  } else if (espera?.tipo === "creditos") {
    title = t("focusCredits");
    body = t("focusCreditsBody");
    action = { href: espera.href, rotulo: t("actCredits") };
  } else if (espera?.tipo === "conectar") {
    title = t("focusConnect");
    body = t("focusConnectBody");
    action = { href: espera.href, rotulo: t("actConnect") };
  }
  const secondary =
    action.href === "/app/grid"
      ? { href: "/app/health", rotulo: t("actOpenHealth") }
      : { href: "/app/grid", rotulo: t("seeGrid") };
  const stats = [
    { label: telemetryLabels.profiles, value: intNum.format(telemetry.profiles), StatIcon: MapPin },
    { label: telemetryLabels.read, value: `${intNum.format(telemetry.read)}/${intNum.format(telemetry.profiles)}`, StatIcon: Activity },
    { label: telemetryLabels.grids, value: `${intNum.format(telemetry.grids)}/${intNum.format(telemetry.profiles)}`, StatIcon: Grid3X3 },
    { label: telemetryLabels.waiting, value: intNum.format(telemetry.waiting), StatIcon: AlertCircle },
    { label: telemetryLabels.credits, value: intNum.format(telemetry.credits), StatIcon: Coins, accent: true },
  ];
  return (
    <section className="oml-card in-focus" aria-labelledby="in-foco-h">
      <div className="in-focus-main">
        <div className="in-focus-head">
          <span className="in-focus-icon" aria-hidden="true">
            <Crosshair size={14} strokeWidth={2} />
          </span>
          <h2 id="in-foco-h" className="in-focus-k">
            {t("focusTitle")}
          </h2>
        </div>
        <p className="in-focus-title">{title}</p>
        <p className="in-focus-body">{body}</p>
        <div className="oml-row in-focus-actions">
          <Link className="oml-btn" href={action.href}>
            <ArrowRight size={15} strokeWidth={2} aria-hidden="true" />
            {action.rotulo}
          </Link>
          <Link className="oml-btn3" href={secondary.href}>
            {secondary.rotulo}
          </Link>
        </div>
      </div>
      <dl className="in-focus-telemetry">
        {stats.map(({ label, value, StatIcon, accent }) => (
          <div key={label} className="in-focus-stat">
            <dt>
              <StatIcon size={13} strokeWidth={1.75} aria-hidden="true" />
              <span>{label}</span>
            </dt>
            <dd data-accent={accent ? "" : undefined}>{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

const STATE_COLOR = { ruim: "bad", atencao: "warn", ok: "ok", sem_leitura: "neutral" } as const;

function ProfileCard({
  p,
  t,
  top3Label,
  num,
  howLongAgo,
  atual,
}: {
  p: HomeProfile;
  t: Translate;
  top3Label: string;
  num: Intl.NumberFormat;
  howLongAgo: (d: Date) => string;
  atual: boolean;
}) {
  const openItems = p.saude ? p.saude.items.filter((i) => i.pointsLost > 0).length : 0;
  return (
    <article className="oml-card in-profile" data-current={atual ? "" : undefined}>
      <div className="oml-row oml-sp in-profile-head">
        <div className="oml-row in-profile-name">
          <span className="oml-av in-av">{initials(p.nome)}</span>
          <div className="oml-col in-tight">
            <Link href={`/app?perfil=${encodeURIComponent(p.id)}`} className="in-profile-link" aria-current={atual ? "page" : undefined}>
              {p.nome}
            </Link>
            <span className="oml-s">{[p.cidade, p.categoria].filter(Boolean).join(" · ")}</span>
          </div>
        </div>
        <span className="in-badge" data-color={STATE_COLOR[p.estado]}>
          <i />
          {t(`status.${p.estado}`)}
        </span>
      </div>
      {p.grade ? (
        <div className="oml-row oml-sp in-profile-rank">
          <div className="oml-col in-tight in-profile-rank-text">
            <span className="oml-s">{t("avgRank")}</span>
            <span className="oml-row in-profile-rank-line">
              <span className="in-profile-num">{num.format(p.grade.avgRank)}</span>
              <span className="in-top3-pill" title={top3Label} aria-label={`${top3Label}: ${p.grade.top3Percent}%`}>
                {p.grade.top3Percent}%
              </span>
            </span>
            <span className="oml-s in-profile-keyword" title={p.grade.keyword}>
              {p.grade.keyword}
            </span>
          </div>
          <Link href="/app/grid" aria-label={t("openGrid", { name: p.nome })} className="in-mini">
            <MiniGrade size={p.grade.size} cells={p.grade.cells} />
          </Link>
        </div>
      ) : (
        <div className="in-profile-noscan">
          <span className="oml-s in-profile-noscan-text">
            <Grid3X3 size={14} strokeWidth={1.75} aria-hidden="true" />
            <span>{t("noScan")}</span>
          </span>
          <Link href="/app/grid" aria-label={`${t("seeGrid")}: ${p.nome}`} className="in-profile-noscan-link">
            {t("seeGrid")}
            <ArrowRight size={13} strokeWidth={2} aria-hidden="true" />
          </Link>
        </div>
      )}
      <hr className="in-line" />
      <div className="oml-col in-profile-data">
        {p.nota !== null ? (
          <span className="oml-row in-stars">
            <Stars nota={p.nota} aria={t("stars", { rating: num.format(p.nota) })} />
            <span className="oml-mono in-strong">{num.format(p.nota)}</span>
            {p.avaliacoes !== null ? <span className="oml-s">· {p.avaliacoes}</span> : null}
          </span>
        ) : (
          <span className="oml-s">{t("noRating")}</span>
        )}
        <div className="oml-col in-tight">
          <div className="oml-row oml-sp">
            <span className="in-t2">{t("fieldsReady")}</span>
            <span className="oml-mono in-strong">{p.saude ? `${p.saude.prontos}/${p.saude.total}` : "–"}</span>
          </div>
          <span className="oml-bar">
            <i style={{ width: p.saude && p.saude.total ? `${Math.round((p.saude.prontos / p.saude.total) * 100)}%` : "0%" }} />
          </span>
        </div>
      </div>
      <div className="oml-row oml-sp in-profile-foot">
        <span className="oml-s">{p.saude ? t("readAgo", { when: howLongAgo(p.saude.lidaEm) }) : t("notRead")}</span>
        {!p.saude ? (
          <Link className="oml-btn2 oml-sm" href="/app/health">
            {t("readNow")}
          </Link>
        ) : openItems ? (
          <Link className="oml-btn2 oml-sm" href="/app/health">
            {t("toReview", { n: openItems })}
          </Link>
        ) : (
          <Link className="oml-btn2 oml-sm" href="/app/health">
            {t("nothingWaiting")}
          </Link>
        )}
      </div>
    </article>
  );
}

type WaitText = { titulo: string; corpo: string; perfil: string | null; acao: string; icon: "pino" | "estrela" | "lista" | "relogio" };

function waitText(e: Wait, t: Translate, itemName: (id: string) => string): WaitText {
  let title: string;
  let body: string;
  let profile: string | null = null;
  let action: string;
  let icon: "pino" | "estrela" | "lista" | "relogio" = "lista";
  switch (e.tipo) {
    case "item":
      title = t(e.falta ? "waitItemMissing" : "waitItemPartial", { item: itemName(e.item) });
      body = t("waitItemBody", { points: e.pontos });
      profile = e.perfil;
      action = t("review");
      icon = "pino";
      break;
    case "ler":
      title = t("waitRead");
      body = t("waitReadBody");
      profile = e.perfil;
      action = t("readNow");
      icon = "relogio";
      break;
    case "creditos":
      title = t("actCredits");
      body = t("waitCreditsBody");
      action = t("open");
      icon = "estrela";
      break;
    case "conectar":
      title = t("actConnect");
      body = t("focusConnectBody");
      action = t("open");
      break;
  }
  return { titulo: title, corpo: body, perfil: profile, acao: action, icon };
}

function WaitRow({ e, t, itemName }: { e: Wait; t: Translate; itemName: (id: string) => string }) {
  const { titulo, corpo, perfil, acao, icon } = waitText(e, t, itemName);
  return (
    <li className="in-item">
      <span className="in-item-icon" data-prio={PRIORITY_ATTR[e.priority]}>
        <Icon nome={icon} />
      </span>
      <div className="oml-col in-item-text">
        <span className="oml-row in-item-title">
          <span>{titulo}</span>
          <span className="in-prio" data-prio={PRIORITY_ATTR[e.priority]}>
            {t(`prio.${e.priority}`)}
          </span>
        </span>
        <span className="in-item-body">
          {perfil ? <strong>{perfil}</strong> : null}
          {perfil ? " · " : null}
          {corpo}
        </span>
      </div>
      <Link className="oml-btn2 oml-sm in-item-action" href={e.href}>
        {acao}
      </Link>
    </li>
  );
}

const QUICK_TOOLS = [
  { href: "/app/grid", titleKey: "quickGrid", bodyKey: "quickGridBody", Icon: Grid3X3 },
  { href: "/app/leads", titleKey: "quickLeads", bodyKey: "quickLeadsBody", Icon: Search },
  { href: "/app/competitors", titleKey: "quickCompetitors", bodyKey: "quickCompetitorsBody", Icon: Users },
  { href: "/app/reports", titleKey: "quickReports", bodyKey: "quickReportsBody", Icon: FileBarChart2 },
  { href: "/app/reviews", titleKey: "quickReviews", bodyKey: "quickReviewsBody", Icon: MessageSquare },
  { href: "/app/keywords", titleKey: "quickKeywords", bodyKey: "quickKeywordsBody", Icon: TrendingUp },
] as const;

function QuickTools({ t }: { t: Translate }) {
  return (
    <section className="oml-card in-quick" aria-labelledby="in-quick-h">
      <div className="oml-col in-tight">
        <h2 id="in-quick-h" className="oml-h2 oml-section-title">
          <span className="oml-section-icon" aria-hidden="true">
            <Compass size={15} strokeWidth={1.8} />
          </span>
          {t("quickToolsTitle")}
        </h2>
        <p className="oml-s">{t("quickToolsSub")}</p>
      </div>
      <ul className="in-quick-list">
        {QUICK_TOOLS.map(({ href, titleKey, bodyKey, Icon: ToolIcon }) => (
          <li key={href}>
            <Link className="in-quick-link" href={href}>
              <span className="in-quick-icon" aria-hidden="true">
                <ToolIcon size={16} strokeWidth={1.75} />
              </span>
              <span className="in-quick-text">
                <span className="in-quick-title">{t(titleKey)}</span>
                <span className="in-quick-body">{t(bodyKey)}</span>
              </span>
              <ChevronRight className="in-quick-chevron" size={16} strokeWidth={1.75} aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function GetStarted({ t, dados, hasAccount, admin }: { t: Translate; dados: HomeData; hasAccount: boolean; admin: boolean }) {
  const steps = [
    { feito: hasAccount, titulo: t("step1"), corpo: t("step1Body"), href: null, acao: null },
    { feito: dados.comGoogle, titulo: t("step2"), corpo: t("step2Body"), href: "/app/connections", acao: t("actConnect") },
    { feito: false, titulo: t("step3"), corpo: t("step3Body"), href: "/app/profile", acao: t("connect") },
    { feito: false, titulo: t("step4"), corpo: t("step4Body"), href: "/app/grid", acao: null },
  ];
  const doneItems = steps.filter((p) => p.feito).length;
  const next = steps.findIndex((p) => !p.feito);
  return (
    <div className="oml-page in-home in-start">
      <PageHeader title={t("newTitle")} lede={t("newLede")} />
      <div className="oml-row in-progress">
        <div className="oml-bar in-progress-bar">
          <i style={{ width: `${(doneItems / steps.length) * 100}%` }} />
        </div>
        <span className="oml-s">{t("newProgress", { done: doneItems, total: steps.length })}</span>
      </div>
      <div className="in-start-grid">
        <section className="oml-card in-steps" aria-labelledby="in-passos-h">
          <h2 id="in-passos-h" className="oml-h2">
            {t("stepsTitle")}
          </h2>
          <ol className="in-steps-list">
            {steps.map((p, i) => {
              const turn = i === next;
              return (
                <li key={i} className="oml-li in-step" data-later={!p.feito && !turn ? "" : undefined}>
                  <span className="in-step-num" data-state={p.feito ? "done" : turn ? "current" : "later"} aria-hidden="true">
                    {p.feito ? "✓" : i + 1}
                  </span>
                  <div className="oml-col in-step-text">
                    <span className="in-strong">{p.titulo}</span>
                    <span className="oml-s">{p.feito ? t("stepDone") : p.corpo}</span>
                  </div>
                  {p.href && p.acao && !p.feito ? (
                    <Link className={turn ? "oml-btn" : "oml-btn2 oml-sm"} href={p.href}>
                      {p.acao}
                    </Link>
                  ) : null}
                </li>
              );
            })}
          </ol>
        </section>
        <div className="oml-col">
          <section className="oml-card in-optional" aria-labelledby="in-opc-h">
            <h2 id="in-opc-h" className="oml-h3">
              {t("optionalTitle")}
            </h2>
            {(
              [
                ...(admin ? ([["/app/extension", "optExt", "optExtBody"]] as const) : []),
                ["/app/pre-analysis", "read", "optPreBody"],
              ] as const
            ).map(([href, a, b]) => (
              <Link key={href} className="oml-li in-option" href={href}>
                <span className="oml-col in-tight in-option-text">
                  <span className="in-strong">{t(a)}</span>
                  <span className="oml-s">{t(b)}</span>
                </span>
                <span aria-hidden="true">›</span>
              </Link>
            ))}
          </section>
          <section className="oml-card in-later" aria-labelledby="in-dep-h">
            <h2 id="in-dep-h" className="oml-h3">
              {t("nextTitle")}
            </h2>
            <div className="in-later-grid">
              {(["avgRank", "nextReviews", "fieldsReady", "waitingTitle"] as const).map((k) => (
                <div key={k} className="oml-soft in-later-tile">
                  <span className="oml-s">{t(k)}</span>
                  <span className="in-later-num">–</span>
                </div>
              ))}
            </div>
            <p className="oml-s">{t("nextBody")}</p>
          </section>
        </div>
      </div>
    </div>
  );
}
