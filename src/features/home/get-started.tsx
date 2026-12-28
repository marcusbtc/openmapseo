import { Check } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { DEFAULT_SIZE } from "@/features/grid/model";
import Link from "@/ui/app/link";
import { AskManager, OpenOnly } from "@/ui/app/opens";
import { PageHeader } from "@/ui/app/page-header";

import { HeroAction } from "./hero-action";
import { MapStage, OPEN_STAGE } from "./map-stage";

export type GetStartedProps = { greeting: string; googleConnected: boolean; hasKeyword: boolean; connectHref: string; linkHref: string };

export async function GetStarted({ greeting, googleConnected, hasKeyword, connectHref, linkHref }: GetStartedProps) {
  const t = await getTranslations("app.dashboard");
  const points = DEFAULT_SIZE * DEFAULT_SIZE;
  const steps = [
    { title: t("startConnect"), body: t("startConnectBody"), done: false },
    { title: t("startKeyword"), body: t("startKeywordBody"), done: hasKeyword },
    { title: t("startRead"), body: t("startReadBody", { n: points }), done: false },
  ];
  const current = steps.findIndex((step) => !step.done);
  return (
    <div className="oml-page in-home">
      <PageHeader title={greeting} lede={t("ledeStart")} />
      <section className="db-hero" data-short="" aria-labelledby="db-start-title">
        <MapStage stage={OPEN_STAGE} pins={null} label={t("mapOpenAria", { n: points })} />
        <div className="db-panel">
          <h2 id="db-start-title" className="db-panel-title">
            {t("startTitle")}
          </h2>
          <p className="db-panel-text">{t("startBody")}</p>
          <div className="db-panel-end">
            <OpenOnly to={connectHref} instead={<AskManager className="db-panel-text" />}>
              <HeroAction href={googleConnected ? "/app/connections/businesses" : connectHref}>{t(googleConnected ? "startChoose" : "connect")}</HeroAction>
              <Link className="db-panel-link" href={linkHref}>
                {t("startLink")}
              </Link>
            </OpenOnly>
          </div>
        </div>
      </section>
      <section className="oml-card db-start" aria-labelledby="db-start-steps">
        <div className="db-start-head">
          <h2 id="db-start-steps" className="oml-h2">
            {t("startSteps")}
          </h2>
          <span className="oml-s">{t("startProgress", { done: steps.filter((step) => step.done).length, total: steps.length })}</span>
        </div>
        <ol>
          {steps.map(({ title, body, done }, index) => (
            <li key={title} aria-current={index === current ? "step" : undefined}>
              <span className="db-start-number" data-state={done ? "done" : index === current ? "current" : "later"} aria-hidden="true">
                {done ? <Check size={16} /> : index + 1}
              </span>
              <span className="db-step-text">
                <strong>{title}</strong>
                <span className="oml-s">{done ? t("startDone") : body}</span>
              </span>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
