import { getLocale, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";

import { ExtensionTarget } from "@/features/extension/target-panel";
import { targetParams, type Target } from "@/features/extension/target";
import type { ReviewsResult, HotelResult } from "@/features/engines/analyses";
import { latestForTarget } from "@/features/engines/store";
import { CACHE_TTL_DAYS } from "@/features/engines/flow";
import { targetMatches, targetKey, engineCost, reviewsLimit, type Motor } from "@/features/engines/prices";
import { BUSINESS_PARAM } from "@/ui/app/business-address";
import { readBalance } from "@/features/gbp/balance";
import { requireUser } from "@/platform/auth/session";

import { EnginePanel } from "./engine-panel";
import { panelTexts } from "./panel-texts";
import { SavedAt } from "./saved-at";
import { ReviewsResultView, HotelResultView } from "./results";

import "./engine.css";

const DAY = 24 * 60 * 60 * 1000;
type ScreenEngine = Exclude<Motor, "categorias-palavra" | "categorias-perfil" | "postagens">;

const LIMITS = [100, 300, 500, 1000];

async function TargetForm({ engine, target, businessId, other = false }: { engine: ScreenEngine; target: Target | null; businessId: string | null; other?: boolean }) {
  const t = await getTranslations("app.motores");
  const notice = engine === "hotel" ? t("missingHotel") : t("missing");
  return (
    <form method="get" className="oml-card" data-engine-form="">
      <div className="cx-engine-fields">
        <label className="oml-lb">
          <span>{t(other ? "otherLinkLabel" : "linkLabel")}</span>
          <input className="oml-in" name="link" type="url" required maxLength={2000} placeholder="https://www.google.com/maps/place/…" />
          <span className={target ? "oml-hint oml-bad" : "oml-hint"}>{target ? notice : t("needLinkHint")}</span>
        </label>
      </div>
      {businessId ? <input type="hidden" name={BUSINESS_PARAM} value={businessId} /> : null}
      {engine === "hotel" ? <input type="hidden" name="hotel" value="1" /> : null}
      <button type="submit" className="oml-btn cx-engine-open">
        {t("open")}
      </button>
    </form>
  );
}

function Result({ engine, result }: { engine: ScreenEngine; result: unknown }) {
  if (engine === "avaliacoes") return <ReviewsResultView r={result as ReviewsResult} />;
  return <HotelResultView r={result as HotelResult} />;
}

type Props = { motor: ScreenEngine; alvo: Target | null; doLink?: boolean; businessId?: string | null; own?: boolean; withoutResult?: ReactNode };

export async function EngineScreen({ motor: engine, alvo: target, doLink = false, businessId = null, own = false, withoutResult: withoutResultData }: Props) {
  const user = await requireUser();
  const [t, ta, locale] = await Promise.all([getTranslations("app.motores"), getTranslations("app.alvo"), getLocale()]);
  if (!targetMatches(engine, target)) {
    const withoutResult = withoutResultData ?? null;
    const otherCost = target ? engineCost(engine, target) : 0;
    return (
      <>
        {target ? <ExtensionTarget alvo={target} doLink={doLink} own={own} custo={otherCost > 0 ? ta("cost", { n: otherCost }) : undefined} /> : null}
        <TargetForm engine={engine} target={target} businessId={businessId} />
        {withoutResult}
      </>
    );
  }
  const cost = engineCost(engine, target);
  const now = new Date();
  const [entry, balance] = await Promise.all([
    latestForTarget(user.accountId, engine, targetKey(engine, target), new Date(now.getTime() - CACHE_TTL_DAYS * DAY)),
    readBalance(user.accountId),
  ]);
  const ready = entry?.status === "pronta" ? entry : null;
  const withoutResult = withoutResultData ?? null;
  const params = targetParams(target);
  const address = { ...(own ? (target.hotel ? { hotel: "1" } : {}) : params), ...(businessId ? { [BUSINESS_PARAM]: businessId } : {}) };
  return (
    <>
      <ExtensionTarget alvo={target} doLink={doLink} own={own}>
        <div className="cx-engine" data-engine={engine}>
          {engine === "avaliacoes" && !ready ? (
            <div className="cx-engine-limit">
              <span className="oml-s" id="motor-limite">
                {t("limitLabel")}
              </span>
              <nav className="oml-seg" aria-labelledby="motor-limite">
                {LIMITS.map((n) => (
                  <a key={n} aria-current={reviewsLimit(target) === n ? "true" : undefined} href={`?${new URLSearchParams({ ...address, limit: String(n) })}`}>
                    {n.toLocaleString(locale)}
                  </a>
                ))}
              </nav>
            </div>
          ) : null}
          {ready ? (
            <SavedAt
              model={t.raw("saved") as string}
              createdAt={ready.createdAt.toISOString()}
              until={new Date(ready.createdAt.getTime() + CACHE_TTL_DAYS * DAY).toISOString()}
            />
          ) : (
            <EnginePanel
                key={`${engine}:${targetKey(engine, target)}`}
                engine={engine}
                params={params}
                cost={cost}
                balance={balance}
                running={entry?.status === "rodando" ? entry.id : null}
                texts={await panelTexts(cost, balance)}
              />
          )}
        </div>
      </ExtensionTarget>
      {ready ? <Result engine={engine} result={ready.result} /> : withoutResult}
      {own ? <TargetForm engine={engine} target={null} businessId={businessId} other /> : null}
    </>
  );
}
