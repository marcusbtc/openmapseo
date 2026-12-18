import { screenTitle } from "@/demo/health";
import { getLocale, getTranslations } from "next-intl/server";

import { originalReviewText } from "@/platform/google-business/review-text";
import type { Metadata } from "next";
import { Check, ChevronDown } from "lucide-react";
import Link from "next/link";

import { PageHeader } from "@/ui/app/page-header";
import { filter, publishableText, type Review, type Stars, type PhaseKind, type Filter } from "@/features/reviews/machine";
import { changeNotice, errorKey, whenLabel } from "@/features/reviews/ui";
import type { Translate } from "@/features/health/types";
import { isGoogleReview } from "@/platform/google-business/replies-api";
import { googleLink } from "@/platform/google-business/replies";

import { approveAction, searchGoogleAction, deliverAction, markSeenAction, requestDraftAction, publishGoogleAction, rejectAction } from "@/features/reviews/actions";
import estilos from "@/features/reviews/reviews.module.css";
import { reviewsContext, readAccount } from "@/features/reviews/account";
import "@/ui/app/reviews-posts.css";
import { clientGuard } from "@/features/team/guard";
import { ReviewTabs } from "@/features/reviews/tabs";
import { queuedCount } from "@/features/reviews/inbox-store";
import { PendingButton } from "@/features/reviews/pending-button";
import { fetchedCount } from "@/features/reviews/fetch-result";
import { ReviewGoalSection } from "@/features/review-goal/section";
import "@/features/review-goal/review-goal.css";

type Search = Record<string, string | string[] | undefined>;

const RATINGS: Stars[] = [1, 2, 3, 4, 5];
const STAGES: PhaseKind[] = ["sem_rascunho", "aguardando", "aprovada", "entregue", "publicada"];
const CONNECT = "/api/app/connect/google-empresa";

function um(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function ratingOf(value: string | undefined): Stars | null {
  const n = Number(value);
  if (n === 1 || n === 2 || n === 3 || n === 4 || n === 5) return n;
  return null;
}

function phaseOf(value: string | undefined): PhaseKind | null {
  if (value === "sem_rascunho" || value === "aguardando" || value === "aprovada" || value === "entregue" || value === "publicada") return value;
  return null;
}

function filterOf(sp: Search): Filter {
  const rating = ratingOf(um(sp.e));
  return {
    estrelas: rating ? [rating] : null,
    fase: phaseOf(um(sp.f)),
    changeOnly: um(sp.m) === "1",
    onlyUnansweredGoogle: um(sp.s) === "1",
  };
}

function initial(name: string): string {
  return [...name.trim()][0]?.toUpperCase() ?? "?";
}

function hrefDe(sp: Search, changes: Partial<Record<"e" | "f" | "m" | "s", string | null>>): string {
  const current = {
    e: um(sp.e) ?? "",
    f: um(sp.f) ?? "",
    m: um(sp.m) ?? "",
    s: um(sp.s) ?? "",
  };
  const q = new URLSearchParams();
  for (const key of ["e", "f", "m", "s"] as const) {
    const value = key in changes ? changes[key] : current[key];
    if (value) q.set(key, value);
  }
  const text = q.toString();
  return text ? `/app/reviews?${text}` : "/app/reviews";
}

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("reviews")) } };
}

export default async function ReviewsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const lockout = await clientGuard();
  if (lockout) return lockout;
  const [sp, tt, locale] = await Promise.all([searchParams, getTranslations("app.reviews"), getLocale()]);
  const t = tt as unknown as Translate;
  const ctx = await reviewsContext();
  if (!ctx) {
    return (
      <div className="oml-page ap">
        <PageHeader title={t("title")} lede={t("noAccount")} />
      </div>
    );
  }
  const [state, google, queued] = await Promise.all([readAccount(ctx.accountId), googleLink(ctx.accountId), queuedCount(ctx.accountId)]);
  const errorCode = errorKey(um(sp.erro));
  const fetched = fetchedCount(sp);
  const error = errorCode ? t(errorCode) : null;
  const starLabel = (n: number) => t("stars", { n });
  const canPublish = (a: Review) => google.tipo === "conectado" && isGoogleReview(a.id) && publishableText(a) !== null;
  const activeFilter = filterOf(sp);
  const list = filter(state.avaliacoes, activeFilter);
  const newItems = state.avaliacoes.filter((a) => a.sinal === "nova").length;
  const changed = state.avaliacoes.filter((a) => a.sinal === "mudou").length;
  const back = hrefDe(sp, {});
  const now = new Date();
  const currentRating = activeFilter.estrelas?.[0] ?? null;
  const none = state.avaliacoes.length === 0;
  const source =
    google.tipo === "conectado" ? (
      <form action={searchGoogleAction}>
        <input type="hidden" name="volta" value={back} />
        <PendingButton className="oml-btn" pendingLabel={t("fetching")}>
          {t("fetchGoogle")}
        </PendingButton>
      </form>
    ) : (
      <a className="oml-btn" href={google.oauth ? CONNECT : "/app/connections"} data-connect-google="">
        {t("connectGoogle")}
      </a>
    );

  return (
    <div className="oml-page ap">
      <PageHeader title={t("title")} lede={t("lede")}>
        {none ? null : source}
      </PageHeader>
      <ReviewTabs current="profile" queued={queued} />
      <ReviewGoalSection accountId={ctx.accountId} />
      {google.tipo === "caiu" ? <p className="oml-notice">{t("googleDropped")}</p> : null}
      {fetched !== null ? (
        <p className="oml-notice" data-tone="ok" role="status">
          {t("fetchDone", { n: fetched })}
        </p>
      ) : null}
      {error ? (
        <p className="oml-notice" data-tone="bad" role="alert">
          {error}
        </p>
      ) : null}
      {newItems + changed > 0 ? (
        <div className={`oml-soft oml-row oml-sp ${estilos.band}`} role="status">
          <span className={estilos.bandText}>{changeNotice(t, newItems, changed)}</span>
          <form action={markSeenAction}>
            <input type="hidden" name="volta" value={back} />
            <button className="oml-btn3 oml-sm" type="submit">
              {t("markSeen")}
            </button>
          </form>
        </div>
      ) : null}
      {none ? (
        <section className="oml-empty">
          <p className="oml-p">{google.tipo === "conectado" ? t("emptyConnected") : t("emptyDisconnected")}</p>
          {source}
        </section>
      ) : (
        <div className={`oml-row ${estilos.filterBar}`}>
          <details className={estilos.menu}>
            <summary className={`oml-btn2 oml-sm ${estilos.trigger}`}>
              <span className={estilos.triggerLabel}>{t("ratingLabel")}</span>
              {currentRating ? starLabel(currentRating) : t("allRatings")}
              <ChevronDown size={16} strokeWidth={1.5} aria-hidden="true" />
            </summary>
            <nav className={`oml-card ${estilos.options}`} aria-label={t("ratingLabel")}>
              <Link className={estilos.option} href={hrefDe(sp, { e: null })} aria-current={currentRating ? undefined : "true"}>
                {t("allRatings")}
                {currentRating ? null : <Check size={16} strokeWidth={1.5} aria-hidden="true" />}
              </Link>
              {RATINGS.map((rating) => (
                <Link key={rating} className={estilos.option} href={hrefDe(sp, { e: String(rating) })} aria-current={currentRating === rating ? "true" : undefined}>
                  {starLabel(rating)}
                  {currentRating === rating ? <Check size={16} strokeWidth={1.5} aria-hidden="true" /> : null}
                </Link>
              ))}
            </nav>
          </details>
          <details className={estilos.menu}>
            <summary className={`oml-btn2 oml-sm ${estilos.trigger}`}>
              <span className={estilos.triggerLabel}>{t("stageLabel")}</span>
              {activeFilter.fase ? t(`stageShort.${activeFilter.fase}`) : t("allStages")}
              <ChevronDown size={16} strokeWidth={1.5} aria-hidden="true" />
            </summary>
            <nav className={`oml-card ${estilos.options}`} aria-label={t("stageLabel")}>
              <Link className={estilos.option} href={hrefDe(sp, { f: null })} aria-current={activeFilter.fase ? undefined : "true"}>
                {t("allStages")}
                {activeFilter.fase ? null : <Check size={16} strokeWidth={1.5} aria-hidden="true" />}
              </Link>
              {STAGES.map((stage) => (
                <Link key={stage} className={estilos.option} href={hrefDe(sp, { f: stage })} aria-current={activeFilter.fase === stage ? "true" : undefined}>
                  {t(`stageShort.${stage}`)}
                  {activeFilter.fase === stage ? <Check size={16} strokeWidth={1.5} aria-hidden="true" /> : null}
                </Link>
              ))}
            </nav>
          </details>
          <Link className={`oml-btn2 oml-sm ${estilos.toggle}`} href={hrefDe(sp, { m: activeFilter.changeOnly ? null : "1" })} aria-current={activeFilter.changeOnly ? "true" : undefined}>
            {t("withChange")}
          </Link>
          <Link
            className={`oml-btn2 oml-sm ${estilos.toggle}`}
            href={hrefDe(sp, { s: activeFilter.onlyUnansweredGoogle ? null : "1" })}
            aria-current={activeFilter.onlyUnansweredGoogle ? "true" : undefined}
          >
            {t("noGoogleReply")}
          </Link>
          {state.creditos > 0 ? <span className={`oml-s ${estilos.spent}`}>{t("creditsSpent", { n: state.creditos })}</span> : null}
        </div>
      )}
      {!none && list.length === 0 ? (
        <section className="oml-empty">
          <p className="oml-p">{t("emptyFilter")}</p>
          <Link className="oml-btn2 oml-sm" href="/app/reviews">
            {t("clearFilters")}
          </Link>
        </section>
      ) : null}
      <ul className={estilos.list} aria-label={t("listLabel")}>
        {list.map((a) => (
          <li key={a.id} className={`oml-card ${estilos.card}`}>
            <div className="oml-row">
              <span className="oml-av" aria-hidden="true">
                {initial(a.autor)}
              </span>
              <div className={`oml-col ${estilos.who}`}>
                <h2 className="oml-h3">{a.autor}</h2>
                <span className="oml-s">{whenLabel(a.criadaEm, now, locale)}</span>
              </div>
              <div className={`oml-row ${estilos.brands}`}>
                {a.sinal === "nova" ? <span className="oml-chip">{t("signalNew")}</span> : null}
                {a.sinal === "mudou" ? <span className="oml-chip">{t("signalChanged")}</span> : null}
                <span className={`oml-mono ${estilos.note} ${a.estrelas <= 2 ? "oml-bad" : a.estrelas === 3 ? "oml-warn" : ""}`}>
                  <span className={estilos.sr}>{starLabel(a.estrelas)}</span>
                  <span aria-hidden="true">{t("outOfFive", { n: a.estrelas })}</span>
                </span>
                <span className="oml-tag">{t(`stageLong.${a.fase.tipo}`)}</span>
              </div>
            </div>
            {originalReviewText(a.texto) ? <p className={`${estilos.text} hang-quote`}>“{originalReviewText(a.texto)}”</p> : <p className={`oml-s ${estilos.text}`}>{t("noText")}</p>}
            {a.fase.tipo !== "sem_rascunho" ? (
              <div className="oml-soft">
                <span className="oml-s">
                  {a.fase.tipo === "aguardando" ? t("draftReply") : a.fase.tipo === "aprovada" ? t("approvedReply") : a.fase.tipo === "publicada" ? t("publishedReply") : t("sentReply")}
                </span>
                <p className={estilos.draft}>{a.fase.texto}</p>
              </div>
            ) : null}
            {a.respostaGoogle && a.fase.tipo !== "publicada" ? (
              <div className="oml-soft">
                <span className="oml-s">{t("googleReply")}</span>
                <p className={estilos.draft}>{a.respostaGoogle}</p>
              </div>
            ) : null}
            <div className={`oml-row ${estilos.actions}`}>
              {a.fase.tipo === "sem_rascunho" ? (
                <form action={requestDraftAction}>
                  <input type="hidden" name="id" value={a.id} />
                  <input type="hidden" name="volta" value={back} />
                  <button className="oml-btn2 oml-sm" type="submit">
                    {t("draftButton", { credits: ctx.preco })}
                  </button>
                </form>
              ) : null}
              {a.fase.tipo === "aguardando" ? (
                <>
                  <form action={approveAction}>
                    <input type="hidden" name="id" value={a.id} />
                    <input type="hidden" name="volta" value={back} />
                    <button className="oml-btn2 oml-sm" type="submit">
                      {t("approve")}
                    </button>
                  </form>
                  <form action={rejectAction}>
                    <input type="hidden" name="id" value={a.id} />
                    <input type="hidden" name="volta" value={back} />
                    <button className="oml-btn3 oml-sm" type="submit">
                      {t("decline")}
                    </button>
                  </form>
                </>
              ) : null}
              {canPublish(a) && (a.fase.tipo === "aprovada" || a.fase.tipo === "entregue") ? (
                <form action={publishGoogleAction}>
                  <input type="hidden" name="id" value={a.id} />
                  <input type="hidden" name="texto" value={a.fase.texto} />
                  <input type="hidden" name="volta" value={back} />
                  <button className="oml-btn2 oml-sm" type="submit">
                    {t("publishGoogle")}
                  </button>
                </form>
              ) : null}
              {a.fase.tipo === "aprovada" ? (
                <form action={deliverAction}>
                  <input type="hidden" name="id" value={a.id} />
                  <input type="hidden" name="volta" value={back} />
                  <button className={canPublish(a) ? "oml-btn3 oml-sm" : "oml-btn2 oml-sm"} type="submit">
                    {t("openWhatsapp")}
                  </button>
                </form>
              ) : null}
              {a.fase.tipo === "entregue" ? (
                <a className="oml-btn2 oml-sm" href={a.fase.link} target="_blank" rel="noopener noreferrer">
                  {t("openWhatsappAgain")}
                  <span className={estilos.sr}> {t("newTab")}</span>
                </a>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
