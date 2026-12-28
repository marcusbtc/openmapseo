import type { ReactNode } from "react";

import type { SearchConsoleState } from "@/platform/google-business/search-console";
import Link from "@/ui/app/link";
import { AskManager, OpenOnly } from "@/ui/app/opens";

import { propertyName } from "./model";
import type { SearchConsoleTexts } from "./texts";

const CONNECT = "/api/app/connect/google-empresa";
const SEARCH_CONSOLE = "https://search.google.com/search-console";
const KNOWN_ERRORS = ["api_desligada", "limite", "indisponivel"] as const;
const MAX_PROPERTIES = 5;
const GHOST_WEEKS = [30, 38, 34, 46, 42, 58, 54, 70, 66, 82, 90, 100];

type KnownError = (typeof KNOWN_ERRORS)[number];

function WeeksDrawing() {
  return (
    <svg viewBox="0 0 132 48" aria-hidden="true">
      {GHOST_WEEKS.map((height, index) => (
        <rect key={index} data-now={index > 7 ? "" : undefined} x={index * 11 + 1} y={48 - height * 0.46} width={8} height={height * 0.46} rx={2} />
      ))}
    </svg>
  );
}

function SearchDrawing() {
  return (
    <svg viewBox="0 0 132 48" aria-hidden="true">
      <rect data-line="" x={1} y={8} width={130} height={32} rx={16} />
      <circle data-line="" cx={20} cy={23} r={6} />
      <path data-line="" d="M24.5 27.5 29 32" />
      <rect x={40} y={21} width={62} height={6} rx={3} />
    </svg>
  );
}

function ClimbDrawing() {
  return (
    <svg viewBox="0 0 132 48" aria-hidden="true">
      <path data-line="" data-dashed="" d="M1 17H131" />
      <path data-line="" d="M20 38C52 38 70 10 104 10" />
      <circle cx={20} cy={38} r={7} />
      <circle data-now="" cx={108} cy={10} r={8} />
    </svg>
  );
}

const PREVIEW = [
  ["arrive", WeeksDrawing],
  ["search", SearchDrawing],
  ["improve", ClimbDrawing],
] as const;

function Preview({ t }: { t: SearchConsoleTexts }) {
  return (
    <section className="sc-guide" aria-labelledby="sc-guide-title">
      <h2 className="sc-guide-title" id="sc-guide-title">
        {t("previewTitle")}
      </h2>
      <ul>
        {PREVIEW.map(([name, Drawing]) => (
          <li key={name}>
            <Drawing />
            <div>
              <h3>{t(`preview.${name}.title`)}</h3>
              <p>{t(`preview.${name}.text`)}</p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function PropertySteps({ account, site, properties, t }: { account: string; site: string; properties: string[]; t: SearchConsoleTexts }) {
  const hidden = properties.length - MAX_PROPERTIES;
  return (
    <section className="sc-guide" aria-labelledby="sc-guide-title">
      <h2 className="sc-guide-title" id="sc-guide-title">
        {t("propertyStepsTitle")}
      </h2>
      <ol>
        {(["open", "add", "back"] as const).map((step, index) => (
          <li key={step}>
            <span className="sc-step" aria-hidden="true">
              {index + 1}
            </span>
            <div>
              <h3>{t(`propertySteps.${step}.title`, { site })}</h3>
              <p>{t(`propertySteps.${step}.text`, { account })}</p>
            </div>
          </li>
        ))}
      </ol>
      {properties.length ? (
        <p className="rk-quiet sc-properties">
          {t("propertyList")} {properties.slice(0, MAX_PROPERTIES).map(propertyName).join(" · ")}
          {hidden > 0 ? ` ${t("propertyMore", { n: hidden })}` : null}
        </p>
      ) : null}
    </section>
  );
}

function NoticeHero({ title, text, action, children }: { title: string; text: string; action: ReactNode; children: ReactNode }) {
  return (
    <div className="oml-hero sc-missing">
      <section className="oml-hero-panel" aria-labelledby="sc-missing-title">
        <h2 className="sc-missing-title" id="sc-missing-title">
          {title}
        </h2>
        <p className="sc-missing-text">{text}</p>
        <div className="rk-panel-end">{action}</div>
      </section>
      {children}
    </div>
  );
}

const appButton = (href: string, label: string) => (
  <OpenOnly to={href} instead={<AskManager className="sc-missing-text" />}>
    <Link href={href} className="oml-btn">
      {label}
    </Link>
  </OpenOnly>
);

const isKnownError = (code: string): code is KnownError => (KNOWN_ERRORS as readonly string[]).includes(code);

export function Notice({ state, site, t }: { state: Exclude<SearchConsoleState, { type: "conectado" }>; site: string | null; t: SearchConsoleTexts }) {
  const reconnect = (oauth: boolean) => (
    <OpenOnly to={CONNECT} instead={<AskManager className="sc-missing-text" />}>
      <a href={oauth ? CONNECT : "/app/connections"} className="oml-btn">
        {t(oauth ? "connect" : "openConnections")}
      </a>
    </OpenOnly>
  );
  const preview = <Preview t={t} />;
  switch (state.type) {
    case "desconectado":
      return (
        <NoticeHero title={t("connectTitle")} text={t("connectText")} action={appButton("/app/connections", t("openConnections"))}>
          {preview}
        </NoticeHero>
      );
    case "caiu":
      return (
        <NoticeHero title={t("droppedTitle")} text={t("droppedText", { local: state.local })} action={reconnect(state.oauth)}>
          {preview}
        </NoticeHero>
      );
    case "sem_escopo":
      return (
        <NoticeHero title={t("scopeTitle")} text={t("scopeText", { local: state.local })} action={reconnect(state.oauth)}>
          {preview}
        </NoticeHero>
      );
    case "sem_site":
      return (
        <NoticeHero title={t("noSite")} text={t("noSiteText")} action={appButton("/app/profile", t("openProfile"))}>
          {preview}
        </NoticeHero>
      );
    case "sem_propriedade":
      return (
        <NoticeHero
          title={t("noPropertyTitle", { site: site ?? state.site })}
          text={t("noPropertyText")}
          action={
            <a href={SEARCH_CONSOLE} target="_blank" rel="noopener noreferrer" className="oml-btn">
              {t("openSearchConsole")}
            </a>
          }
        >
          <PropertySteps account={state.local} site={site ?? state.site} properties={state.properties} t={t} />
        </NoticeHero>
      );
    case "erro":
      return (
        <NoticeHero title={t("errorTitle")} text={t(`error.${isKnownError(state.code) ? state.code : "outro"}`)} action={appButton("/app/search-console", t("tryAgain"))}>
          {preview}
        </NoticeHero>
      );
  }
}

export function NotShownYet({ site, t }: { site: string; t: SearchConsoleTexts }) {
  return (
    <NoticeHero title={t("notShownTitle", { site })} text={t("notShownText")} action={appButton("/app/site-audit", t("openSiteAudit"))}>
      <Preview t={t} />
    </NoticeHero>
  );
}
