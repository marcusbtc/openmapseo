import { ArrowRight, MousePointer2 } from "lucide-react";
import Link from "@/features/site/local-link";
import { getLocale, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";

import { PinBrand } from "@/demo/components/brand";
import { DotPair } from "@/features/site/dot-field";
import { Figure } from "@/features/site/figure";
import { FinalCall } from "@/features/site/final-call";
import { activeDiscount, discountDate } from "@/features/billing/discount";
import { PROFILES_PER_POST } from "@/features/posts/limits";
import { CLAIM_GRID_SIDE, healthPrice, sampleGridPrice } from "@/features/site/price-claims";
import { SAMPLE_GRID_DATA, sampleGridRanks, sampleGridStats } from "@/demo/grid";
import { SAMPLE_HEALTH_SCORE, healthCount } from "@/demo/health";
import { entryPrice } from "@/features/billing/fee-text";
import { isBillingOn } from "@/features/billing/mode";
import { top3Percent } from "@/features/grid/model";
import { publicRepoUrl } from "@/features/site/legal";
import { Pins } from "@/features/site/pins";
import { Plans } from "@/features/site/plans";
import { SiteVideo } from "@/features/site/site-video";

const MENU = ["menuGrid", "menuCompetitors", "menuKeywords", "menuHealth", "menuReviews", "menuPosts", "menuLeads"] as const;

const WORKS = ["gbp", "maps", "search"] as const;

const OPEN_SOURCE_POINTS = ["openPoint1", "openPoint2", "openPoint3"] as const;

function selfHostCommands(repo: string): string[] {
  return [`git clone ${repo} openmapseo`, "cd openmapseo", "docker compose up -d"];
}

const PROFILES = [
  ["Padaria do Largo", "Vale Verde", false],
  ["Padaria do Largo", "Centro", true],
  ["Padaria do Largo", "Jardim", false],
  ["Café do Largo", "Vale Verde", false],
] as const;

type Translate = (key: string, values?: Record<string, string | number>) => string;

function faqPriceAnswer(t: Translate, locale: string): string {
  const discount = activeDiscount(new Date());
  const health = healthPrice(discount);
  const grid = sampleGridPrice(discount);
  const values = { health: health.regular, grid: grid.regular, size: CLAIM_GRID_SIDE };
  if (!discount || health.launch === null || grid.launch === null) return t("faq5a", values);
  return t("faq5aLaunch", { ...values, launchHealth: health.launch, launchGrid: grid.launch, date: discountDate(discount.until, locale) });
}

export async function Landing() {
  const t = await getTranslations("site.home");
  const locale = await getLocale();
  const number = (value: number, houses = 0) =>
    new Intl.NumberFormat(locale, { minimumFractionDigits: houses, maximumFractionDigits: houses }).format(value);
  const stats = sampleGridStats();
  const repo = publicRepoUrl();
  const priceAnswer = faqPriceAnswer((key, values) => t(key, values), locale);
  const paywall = isBillingOn() ? (await getTranslations("site.plans"))("paywall", { from: await entryPrice() }) : null;
  return (
    <div className="home">
      <section className="home-hero band band-first" aria-labelledby="inicio-titulo">
        <DotPair seed={11} />
        <div className="home-hero-text">
          {repo ? (
            <Link className="hero-badge" href="/docs/self-host">
              <span>{t("openBadge")}</span>
              {t("openGuide")}
              <ArrowRight size={14} aria-hidden="true" />
            </Link>
          ) : null}
          <h1 id="inicio-titulo">
            {t("titleLead")} <span className="accent">{t("titleAccent")}</span>
          </h1>
          <p className="home-hero-lede">{t("lede")}</p>
          <div className="home-actions">
            <Link className="btn-solid" href="/signup">
              {t("cta")}
            </Link>
            <Link className="btn-line" href="/demo">
              {t("seeDemo")}
            </Link>
          </div>
        </div>
        <div className="ring home-hero-demo">
          <figure className="home-panel" role="img" aria-label={t("panel.label")}>
            <div className="home-panel-inner">
              <div className="home-panel-side">
                <span className="home-panel-brand">
                  <PinBrand id="painel" tamanho={18} />
                  Open Map SEO
                </span>
                <span className="home-panel-profiles">
                  <span>{t("panel.business")}</span>
                  <span>{t("panel.businessPlace")}</span>
                </span>
                {MENU.map((item, index) => (
                  <span key={item} className="home-panel-item" data-active={index === 0 ? "true" : "false"}>
                    {t(`panel.${item}`)}
                  </span>
                ))}
              </div>
              <div className="home-panel-content">
                <div className="home-panel-greeting">
                  <div>
                    <span>{t("panel.gridMeta", { points: stats.points })}</span>
                    <span>{t("panel.gridKeyword")}</span>
                  </div>
                  <span className="home-panel-tools">
                    <span className="home-panel-data">{t("panel.date")}</span>
                    <span className="home-panel-run">
                      {t("panel.run")}
                      <MousePointer2 className="home-panel-cursor" size={20} aria-hidden="true" />
                    </span>
                  </span>
                </div>
                <div className="home-panel-charts">
                  <div className="home-panel-box home-panel-map">
                    <Pins voce={t("panel.you")} rotulo={t("panel.gridTitle")} />
                  </div>
                  <div className="home-panel-kpis">
                    <Kpi rotulo={t("panel.rank")} valor={number(stats.average, 1)} nota={t("panel.rankNote", { points: stats.points })} />
                    <Kpi rotulo={t("panel.top3")} valor={t("panel.top3Value", { n: stats.inTop3, total: stats.points })} nota={t("panel.top3Note", { percent: top3Percent(stats.inTop3, stats.points) })} />
                    <Kpi rotulo={t("panel.health")} valor={t("panel.healthValue", { score: SAMPLE_HEALTH_SCORE })} nota={t("panel.healthNote", { open: healthCount().open })} />
                  </div>
                </div>
              </div>
            </div>
          </figure>
        </div>
      </section>

      <section className="home-with band" aria-labelledby="home-with-title">
        <h2 id="home-with-title" className="band-kicker">
          {t("worksWith")}
        </h2>
        <ul>
          {WORKS.map((item) => (
            <li key={item}>{t(`works.${item}`)}</li>
          ))}
        </ul>
      </section>

      <section className="home-phrase band" aria-labelledby="home-phrase-title">
        <div className="band-head">
          <h2 id="home-phrase-title">
            {t("statement")} <span className="accent">{t("statementQuiet")}</span>
          </h2>
          <p className="band-sub">{t("statementBody", { size: CLAIM_GRID_SIDE, points: CLAIM_GRID_SIDE * CLAIM_GRID_SIDE })}</p>
        </div>
        <div className="band-body">
          <p className="band-kicker">{t("videoTitle")}</p>
          <div className="ring">
            <SiteVideo id="demo" />
          </div>
        </div>
      </section>

      <section className="home-section band" aria-labelledby="inicio-funcoes">
        <div className="band-head band-head-row">
          <h2 id="inicio-funcoes">{t("featuresTitle")}</h2>
          <Link className="btn-line" href="/features">
            {t("seeFeatures")}
            <ArrowRight size={14} aria-hidden="true" />
          </Link>
        </div>
        <div className="home-figures">
          <Figure
            titulo={t("figGridTitle")}
            legenda={t("figGridCaption")}
            window={t("panel.menuGrid")}
            active={1}
            about={
              <>
                <Floating place="grid">
                  <span className="mini-float-gray">{t("figGridWhere")}</span>
                  <span className="mini-float-number">#1</span>
                  <span className="mini-float-up">{t("figGridUp")}</span>
                </Floating>
                <Cursor place="grid" />
              </>
            }
          >
            <span className="mini-tag">{t("figGridKeyword")}</span>
            <Pins voce={t("panel.you")} rotulo={t("figGridTitle")} grade={sampleGridRanks(SAMPLE_GRID_DATA)} />
          </Figure>
          <Figure
            titulo={t("figReviewsTitle")}
            legenda={t("figReviewsCaption")}
            window={t("panel.menuReviews")}
            active={2}
            about={
              <>
                <Floating place="reviews">
                  <span className="mini-float-gray">★★☆☆☆ · {t("figReviewsWho")}</span>
                  <span className="hang-quote">{t("figReviewsQuote")}</span>
                  <span className="mini-float-draft">{t("figReviewsDraft")}</span>
                  <span className="mini-float-button">{t("figReviewsApprove")}</span>
                </Floating>
                <Cursor place="reviews" />
              </>
            }
          >
            {[0, 1, 2, 3].map((row) => (
              <span key={row} className="mini-line">
                <i className="mini-ball" />
                <span className="mini-stack">
                  <i className="mini-dash mini-dash-40" data-strong="true" />
                  <i className="mini-dash mini-dash-80" />
                </span>
              </span>
            ))}
          </Figure>
          <Figure
            titulo={t("figCalendarTitle")}
            legenda={t("figCalendarCaption")}
            window={t("panel.menuPosts")}
            active={3}
            about={
              <>
                <Floating place="calendar">
                  <span>{t("figCalendarPost")}</span>
                  <span className="mini-float-gray">{t("figCalendarProfiles")}</span>
                </Floating>
                <Cursor place="calendar" />
              </>
            }
          >
            <i className="mini-dash mini-dash-36" data-strong="true" />
            <span className="mini-calendar">
              {Array.from({ length: 21 }, (_, day) => (
                <span key={day} data-post={day === 1 || day === 5 || day === 15 ? "true" : "false"}>
                  {day + 1}
                </span>
              ))}
            </span>
          </Figure>
          <Figure
            titulo={t("figCategoriesTitle")}
            legenda={t("figCategoriesCaption")}
            window={t("panel.menuCategories")}
            active={4}
          >
            {(["figCategoriesA", "figCategoriesB", "figCategoriesC"] as const).map((key, index) => (
              <span key={key} className="mini-line">
                <span className="mini-stack" data-line={index === 2 ? "true" : undefined}>
                  <span className="mini-name">{t(key)}</span>
                  {index === 2 ? <span className="mini-missing">{t("figCategoriesMissing")}</span> : null}
                </span>
                <span className="mini-meter">
                  <i style={{ width: `${88 - index * 22}%` }} />
                </span>
              </span>
            ))}
            <span className="mini-line">
              <i className="mini-dash mini-dash-50" />
            </span>
          </Figure>
          <Figure
            titulo={t("figPreTitle")}
            legenda={t("figPreCaption")}
            window={t("panel.menuDashboard")}
            active={0}
            about={
              <Floating place="report">
                <span className="mini-pdf">PDF</span>
                <span>Padaria do Largo</span>
              </Floating>
            }
          >
            <span className="mini-tag">{t("figPreReady")}</span>
            {[0, 1, 2, 3, 4].map((row) => (
              <span key={row} className="mini-line">
                <i className={row < 3 ? "mini-ball mini-ball-ok" : "mini-ball"} />
                <i className="mini-dash" style={{ width: `${70 - row * 6}%` }} />
              </span>
            ))}
          </Figure>
          <Figure
            titulo={t("figHomeTitle")}
            legenda={t("figHomeCaption")}
            window={t("panel.menuDashboard")}
            active={0}
            about={
              <>
                <Floating place="profiles">
                  <span className="mini-float-profile">
                    <span>{t("figHomeAll")}</span>
                    <span>4</span>
                  </span>
                  {PROFILES.map(([name, city, active]) => (
                    <span key={`${name}-${city}`} className="mini-float-profile" data-active={active ? "true" : "false"}>
                      <span>{name}</span>
                      <span>{city}</span>
                    </span>
                  ))}
                </Floating>
                <Cursor place="profiles" />
              </>
            }
          >
            <i className="mini-dash mini-dash-44" data-strong="true" />
            <i className="mini-dash mini-dash-70" />
          </Figure>
        </div>
      </section>

      <section className="home-steps-section band" aria-labelledby="inicio-passos">
        <div className="band-head">
          <h2 id="inicio-passos">{t("howTitle")}</h2>
        </div>
        <ol className="home-steps">
          {([1, 2, 3] as const).map((step) => (
            <li key={step} className="ring">
              <span className="ring-card">
                <span className="home-step-n" aria-hidden="true">
                  {String(step).padStart(2, "0")}
                </span>
                <span className="home-step-title">{t(`step${step}Title`)}</span>
                <span className="home-step-text">{t(`step${step}`)}</span>
              </span>
            </li>
          ))}
        </ol>
      </section>

      {repo ? (
        <section className="home-open-source band" aria-labelledby="home-open-source-title">
          <div className="home-open-source-text">
            <span className="band-kicker">{t("openBadge")}</span>
            <h2 id="home-open-source-title">{t("openTitle")}</h2>
            <p>{t("openLede")}</p>
            <ul>
              {OPEN_SOURCE_POINTS.map((key) => (
                <li key={key}>{t(key)}</li>
              ))}
            </ul>
            <div className="home-actions home-actions-start">
              <a className="btn-solid" href={repo}>
                {t("openCode")}
              </a>
              <Link className="btn-line" href="/docs/self-host">
                {t("openGuide")}
              </Link>
            </div>
          </div>
          <div className="code-window">
            <div className="code-window-bar" aria-hidden="true">
              <i />
              <i />
              <i />
              <span>terminal</span>
            </div>
            <pre className="home-open-source-terminal" aria-label={t("openTerminal")}>
              <code>
                {selfHostCommands(repo).map((command) => (
                  <span key={command}>
                    <span aria-hidden="true">$ </span>
                    {command}
                    {"\n"}
                  </span>
                ))}
              </code>
            </pre>
          </div>
        </section>
      ) : null}

      <div className="band">
        <Plans />
      </div>

      <section className="home-faq band" aria-labelledby="inicio-faq">
        <h2 id="inicio-faq">{t("faqTitle")}</h2>
        <div>
          {([1, 2, 3, 4, 5, 6] as const).map((item) => (
            <details key={item} open={item === 1}>
              <summary>
                {t(`faq${item}q`)}
                <span aria-hidden="true">+</span>
              </summary>
              <p>
                {item === 5
                  ? priceAnswer
                  : item === 2
                    ? t("faq2a", { profiles: PROFILES_PER_POST })
                    : item === 6 && !repo
                    ? t("faq6aSoon")
                    : t(`faq${item}a`)}
              </p>
            </details>
          ))}
        </div>
      </section>

      <FinalCall title={t("finalTitle")} note={paywall} primary={t("cta")} secondary={t("seePricing")} secondaryHref="/pricing" />
    </div>
  );
}

function Kpi({ rotulo, valor, nota, sobe = false }: { rotulo: string; valor: string; nota: string; sobe?: boolean }) {
  return (
    <div className="home-panel-kpi">
      <span>{rotulo}</span>
      <span>{valor}</span>
      <span data-up={sobe ? "true" : "false"}>{nota}</span>
    </div>
  );
}

const FLOATING = {
  grid: "mini-float mini-float-grid",
  reviews: "mini-float mini-float-reviews",
  calendar: "mini-float mini-float-calendar",
  report: "mini-float mini-float-report",
  profiles: "mini-float mini-float-profiles",
} as const;

const CURSOR = {
  grid: "mini-cursor mini-cursor-grid",
  reviews: "mini-cursor mini-cursor-reviews",
  calendar: "mini-cursor mini-cursor-calendar",
  profiles: "mini-cursor mini-cursor-profiles",
} as const;

function Floating({ place, children }: { place: keyof typeof FLOATING; children: ReactNode }) {
  return <span className={FLOATING[place]}>{children}</span>;
}

function Cursor({ place }: { place: keyof typeof CURSOR }) {
  return (
    <span className={CURSOR[place]}>
      <MousePointer2 size={20} />
    </span>
  );
}
