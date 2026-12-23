import Link from "@/ui/app/link";
import type { ReactNode } from "react";

import type { Translate } from "@/features/health/types";
import type { HomeData } from "@/features/home/data";
import { PageHeader } from "@/ui/app/page-header";

type GetStartedProps = { t: Translate; dados: HomeData; hasAccount: boolean; admin: boolean; connectHref: string; plan: ReactNode };

export function GetStarted({ t, dados, hasAccount, admin, connectHref, plan }: GetStartedProps) {
  const steps = [
    { feito: hasAccount, titulo: t("step1"), corpo: t("step1Body"), href: null, acao: null },
    { feito: dados.comGoogle, titulo: t("step2"), corpo: t("step2Body"), href: "/app/connections", acao: t("actConnect") },
    { feito: false, titulo: t("step3"), corpo: t("step3Body"), href: connectHref, acao: t("connect") },
    { feito: false, titulo: t("step4"), corpo: t("step4Body"), href: "/app/grid", acao: null },
  ];
  const doneItems = steps.filter((p) => p.feito).length;
  const next = steps.findIndex((p) => !p.feito);
  return (
    <div className="oml-page in-home in-start">
      <PageHeader title={t("newTitle")} lede={t("newLede")} />
      {plan ? null : (
        <div className="oml-row in-progress">
          <div className="oml-bar in-progress-bar">
            <i style={{ width: `${(doneItems / steps.length) * 100}%` }} />
          </div>
          <span className="oml-s">{t("newProgress", { done: doneItems, total: steps.length })}</span>
        </div>
      )}
      <div className="in-start-grid">
        {plan ?? (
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
        )}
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
