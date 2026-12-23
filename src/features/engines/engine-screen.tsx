import { getLocale, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";

import { ExtensionTarget } from "@/features/extension/target-panel";
import { targetParams, type Target } from "@/features/extension/target";
import type { ReviewsResult, CategoriesResult, HotelResult, PostsResult } from "@/features/engines/analyses";
import { balanceOf, latestForTarget } from "@/features/engines/store";
import { CACHE_TTL_DAYS } from "@/features/engines/flow";
import { targetMatches, targetKey, engineCost, reviewsLimit, type Motor } from "@/features/engines/prices";
import { BUSINESS_PARAM } from "@/features/businesses/address";
import { requireUser } from "@/platform/auth/session";

import { EnginePanel } from "./engine-panel";
import { SavedAt } from "./saved-at";
import { ReviewsResultView, CategoriesResultView, HotelResultView, PostsResultView } from "./results";

import "./engine.css";

const DAY = 24 * 60 * 60 * 1000;
const LIMITS = [100, 300, 500, 1000];

async function TargetForm({ motor, alvo, businessId, other = false }: { motor: Motor; alvo: Target | null; businessId: string | null; other?: boolean }) {
  const t = await getTranslations("app.motores");
  const notice = motor === "hotel" ? t("missingHotel") : motor === "categorias-palavra" ? t("missingWord") : t("missing");
  return (
    <form method="get" className="oml-card" data-engine-form="">
      <div className="cx-engine-fields">
        {motor === "categorias-palavra" ? (
          <label className="oml-lb">
            <span>{t("keywordLabel")}</span>
            <input className="oml-in" name="q" required maxLength={120} defaultValue={alvo?.keyword ?? ""} />
          </label>
        ) : null}
        <label className="oml-lb">
          <span>{t(other ? "otherLinkLabel" : "linkLabel")}</span>
          <input className="oml-in" name="link" type="url" required maxLength={2000} placeholder="https://www.google.com/maps/place/…" />
          <span className={alvo ? "oml-hint oml-bad" : "oml-hint"}>{alvo ? notice : t("needLinkHint")}</span>
        </label>
      </div>
      {businessId ? <input type="hidden" name={BUSINESS_PARAM} value={businessId} /> : null}
      {motor === "hotel" ? <input type="hidden" name="hotel" value="1" /> : null}
      {motor === "categorias-palavra" ? <input type="hidden" name="mode" value="keyword" /> : null}
      {motor === "categorias-perfil" ? <input type="hidden" name="mode" value="profile" /> : null}
      <button type="submit" className="oml-btn cx-engine-open">
        {t("open")}
      </button>
    </form>
  );
}

function Result({ motor, result }: { motor: Motor; result: unknown }) {
  if (motor === "avaliacoes") return <ReviewsResultView r={result as ReviewsResult} />;
  if (motor === "postagens") return <PostsResultView r={result as PostsResult} />;
  if (motor === "hotel") return <HotelResultView r={result as HotelResult} />;
  return <CategoriesResultView r={result as CategoriesResult} />;
}

type Props = { motor: Motor; alvo: Target | null; doLink?: boolean; businessId?: string | null; own?: boolean; withoutResult?: ReactNode };

export async function EngineScreen({ motor, alvo, doLink = false, businessId = null, own = false, withoutResult: withoutResultData }: Props) {
  const user = await requireUser();
  const [t, ta, locale] = await Promise.all([getTranslations("app.motores"), getTranslations("app.alvo"), getLocale()]);
  if (!targetMatches(motor, alvo)) {
    const withoutResult = withoutResultData ?? null;
    const otherCost = alvo ? engineCost(motor, alvo) : 0;
    return (
      <>
        {alvo ? <ExtensionTarget alvo={alvo} doLink={doLink} own={own} custo={otherCost > 0 ? ta("cost", { n: otherCost }) : undefined} /> : null}
        <TargetForm motor={motor} alvo={alvo} businessId={businessId} />
        {withoutResult}
      </>
    );
  }
  const cost = engineCost(motor, alvo);
  const now = new Date();
  const [entry, balance] = await Promise.all([
    latestForTarget(user.accountId, motor, targetKey(motor, alvo), new Date(now.getTime() - CACHE_TTL_DAYS * DAY)),
    balanceOf(user.accountId),
  ]);
  const ready = entry?.status === "pronta" ? entry : null;
  const withoutResult = withoutResultData ?? null;
  const params = targetParams(alvo);
  const address = { ...(own ? (alvo.hotel ? { hotel: "1" } : {}) : params), ...(businessId ? { [BUSINESS_PARAM]: businessId } : {}) };
  return (
    <>
      <ExtensionTarget alvo={alvo} doLink={doLink} own={own}>
        <div className="cx-engine" data-engine={motor}>
          {motor === "avaliacoes" && !ready ? (
            <div className="cx-engine-limit">
              <span className="oml-s" id="motor-limite">
                {t("limitLabel")}
              </span>
              <nav className="oml-seg" aria-labelledby="motor-limite">
                {LIMITS.map((n) => (
                  <a key={n} aria-current={reviewsLimit(alvo) === n ? "true" : undefined} href={`?${new URLSearchParams({ ...address, limit: String(n) })}`}>
                    {n.toLocaleString(locale)}
                  </a>
                ))}
              </nav>
            </div>
          ) : null}
          {ready ? (
            <SavedAt
              modelo={t.raw("saved") as string}
              criadaEm={ready.createdAt.toISOString()}
              ate={new Date(ready.createdAt.getTime() + CACHE_TTL_DAYS * DAY).toISOString()}
            />
          ) : (
            <EnginePanel
                motor={motor}
                params={params}
                custo={cost}
                saldo={balance}
                rodando={entry?.status === "rodando" ? entry.id : null}
                texts={{
                  run: t("run", { n: cost }),
                  confirmTitle: t("confirmTitle", { n: cost }),
                  confirmText: t.raw(cost > 0 ? "confirmText" : "confirmTextFree") as string,
                  confirm: t("confirm", { n: cost }),
                  cancel: t("cancel"),
                  running: t("running"),
                  failed: t.raw(cost > 0 ? "failed" : "failedFree") as string,
                  noCredits: t.raw("noCredits") as string,
                  notConfigured: t("notConfigured"),
                  badTarget: t("badTarget"),
                  priceChanged: t("priceChanged"),
                  retry: t("retry"),
                  balance: t("balance", { balance }),
                }}
              />
          )}
        </div>
      </ExtensionTarget>
      {ready ? <Result motor={motor} result={ready.result} /> : withoutResult}
      {own ? <TargetForm motor={motor} alvo={null} businessId={businessId} other /> : null}
    </>
  );
}
