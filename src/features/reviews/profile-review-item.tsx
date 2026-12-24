import { BUSINESS_PARAM } from "@/features/businesses/address";
import type { Translate } from "@/features/health/types";
import type { ReviewsContext } from "@/features/reviews/account";
import { approveAction, publishGoogleAction, rejectAction, requestDraftAction } from "@/features/reviews/actions";
import type { Review } from "@/features/reviews/machine";
import estilos from "@/features/reviews/reviews.module.css";
import { ReviewHead } from "@/features/reviews/review-head";
import { reviewStatus, type ReviewStatus } from "@/features/reviews/summary";
import { whenLabel } from "@/features/reviews/ui";
import { AutoReplyNote, AutoReplyTag } from "@/features/reviews/auto-reply/auto-reply-note";
import type { AutoProgress } from "@/features/reviews/auto-reply/auto-reply-model";
import { originalReviewText } from "@/platform/google-business/review-text";

const STATUS_TONE: Record<ReviewStatus, "ok" | "warn" | undefined> = { waiting: "warn", draft: undefined, approved: undefined, answered: "ok" };

export function ProfileReviewItem({
  a,
  auto,
  t,
  inboxT,
  starLabel,
  locale,
  now,
  ctx,
  businessId,
  back,
  canPublish,
}: {
  a: Review;
  auto: AutoProgress | undefined;
  t: Translate;
  inboxT: Translate;
  starLabel: (n: number) => string;
  locale: string;
  now: Date;
  ctx: Pick<ReviewsContext, "preco">;
  businessId: string;
  back: string;
  canPublish: boolean;
}) {
  const text = originalReviewText(a.texto);
  const status = reviewStatus(a);
  return (
    <li className={estilos.item} data-status={status}>
      <ReviewHead author={a.autor} stars={a.estrelas} starsLabel={starLabel(a.estrelas)} meta={whenLabel(a.criadaEm, now, locale)}>
        {a.sinal === "nova" ? <span className="oml-chip">{t("signalNew")}</span> : null}
        {a.sinal === "mudou" ? <span className="oml-chip">{t("signalChanged")}</span> : null}
        {auto ? <AutoReplyTag auto={auto} t={inboxT} /> : null}
        <span className="oml-tag" data-tone={STATUS_TONE[status]}>
          {t(`status.${status}`)}
        </span>
      </ReviewHead>
      <div className={estilos.body}>
        <p className={text ? estilos.text : "oml-s"}>{text || t("noText")}</p>
        {a.fase.tipo !== "sem_rascunho" ? (
          <div className={`oml-soft ${estilos.reply}`}>
            <span className={estilos.replyLabel}>{a.fase.tipo === "aguardando" ? t("draftReply") : a.fase.tipo === "aprovada" ? t("approvedReply") : t("publishedReply")}</span>
            <p className={estilos.draft}>{a.fase.texto}</p>
          </div>
        ) : null}
        {a.respostaGoogle && a.fase.tipo !== "publicada" ? (
          <div className={`oml-soft ${estilos.reply}`}>
            <span className={estilos.replyLabel}>{t("googleReply")}</span>
            <p className={estilos.draft}>{a.respostaGoogle}</p>
          </div>
        ) : null}
        {auto ? <AutoReplyNote auto={auto} shown={a.respostaGoogle ?? (a.fase.tipo === "publicada" ? a.fase.texto : null)} t={inboxT} /> : null}
        <div className={`oml-row ${estilos.actions}`}>
          {a.fase.tipo === "sem_rascunho" ? (
            <form action={requestDraftAction}>
              <input type="hidden" name="id" value={a.id} />
              <input type="hidden" name="volta" value={back} />
              <input type="hidden" name={BUSINESS_PARAM} value={businessId} />
              <button className={`${status === "answered" ? "oml-btn3" : "oml-btn2"} oml-sm`} type="submit">
                {t("draftButton", { credits: ctx.preco })}
              </button>
            </form>
          ) : null}
          {a.fase.tipo === "aguardando" ? (
            <>
              <form action={approveAction}>
                <input type="hidden" name="id" value={a.id} />
                <input type="hidden" name="volta" value={back} />
                <input type="hidden" name={BUSINESS_PARAM} value={businessId} />
                <button className="oml-btn2 oml-sm" type="submit">
                  {t("approve")}
                </button>
              </form>
              <form action={rejectAction}>
                <input type="hidden" name="id" value={a.id} />
                <input type="hidden" name="volta" value={back} />
                <input type="hidden" name={BUSINESS_PARAM} value={businessId} />
                <button className="oml-btn3 oml-sm" type="submit">
                  {t("decline")}
                </button>
              </form>
            </>
          ) : null}
          {canPublish && a.fase.tipo === "aprovada" ? (
            <form action={publishGoogleAction}>
              <input type="hidden" name="id" value={a.id} />
              <input type="hidden" name="texto" value={a.fase.texto} />
              <input type="hidden" name="volta" value={back} />
              <input type="hidden" name={BUSINESS_PARAM} value={businessId} />
              <button className="oml-btn2 oml-sm" type="submit">
                {t("publishGoogle")}
              </button>
            </form>
          ) : null}
        </div>
      </div>
    </li>
  );
}
