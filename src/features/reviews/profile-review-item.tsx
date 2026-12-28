import { BUSINESS_PARAM } from "@/ui/app/business-address";
import type { Translate } from "@/features/health/types";
import type { ReviewsContext } from "@/features/reviews/account";
import { approveAction, publishGoogleAction, rejectAction, requestDraftAction } from "@/features/reviews/actions";
import type { Review } from "@/features/reviews/machine";
import styles from "@/features/reviews/reviews.module.css";
import { ReviewHead } from "@/features/reviews/review-head";
import { reviewStatus, type ReviewStatus } from "@/features/reviews/summary";
import { whenLabel } from "@/features/reviews/ui";
import { AutoReplyNote, AutoReplyTag } from "@/features/reviews/auto-reply/auto-reply-note";
import type { AutoProgress } from "@/features/reviews/auto-reply/auto-reply-model";
import { originalReviewText } from "@/platform/google-business/review-text";
import { ActionForm, PendingButton } from "@/ui/state/action-form";
import { WriterOnly } from "@/ui/app/writer";
import Link from "@/ui/app/link";
import { reviewAnchor } from "@/features/reviews/review-anchor";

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
  ctx: Pick<ReviewsContext, "price">;
  businessId: string;
  back: string;
  canPublish: boolean;
}) {
  const text = originalReviewText(a.texto);
  const status = reviewStatus(a);
  const anchor = reviewAnchor(a.id);
  return (
    <li className={styles.item} id={anchor} data-status={status}>
      <ReviewHead author={a.autor} stars={a.estrelas} starsLabel={starLabel(a.estrelas)} meta={whenLabel(a.criadaEm, now, locale)}>
        {a.sinal === "nova" ? <span className="oml-chip">{t("signalNew")}</span> : null}
        {a.sinal === "mudou" ? <span className="oml-chip">{t("signalChanged")}</span> : null}
        {auto ? <AutoReplyTag auto={auto} t={inboxT} /> : null}
        <span className="oml-tag" data-tone={STATUS_TONE[status]}>
          {t(`status.${status}`)}
        </span>
      </ReviewHead>
      <div className={styles.body}>
        <p className={text ? styles.text : "oml-s"}>{text || t("noText")}</p>
        {a.fase.tipo !== "sem_rascunho" ? (
          <div className={`oml-soft ${styles.reply}`}>
            <span className={styles.replyLabel}>{a.fase.tipo === "aguardando" ? t("draftReply") : a.fase.tipo === "aprovada" ? t("approvedReply") : t("publishedReply")}</span>
            <p className={styles.draft}>{a.fase.texto}</p>
          </div>
        ) : null}
        {a.respostaGoogle && a.fase.tipo !== "publicada" ? (
          <div className={`oml-soft ${styles.reply}`}>
            <span className={styles.replyLabel}>{t("googleReply")}</span>
            <p className={styles.draft}>{a.respostaGoogle}</p>
          </div>
        ) : null}
        {auto ? <AutoReplyNote auto={auto} shown={a.respostaGoogle ?? (a.fase.tipo === "publicada" ? a.fase.texto : null)} t={inboxT} /> : null}
        <WriterOnly>
          <div className={`oml-row ${styles.actions}`}>
            {a.fase.tipo === "sem_rascunho" ? (
              <ActionForm action={requestDraftAction}>
                <input type="hidden" name="id" value={a.id} />
                <input type="hidden" name="volta" value={back} />
                <input type="hidden" name={BUSINESS_PARAM} value={businessId} />
                <PendingButton className={`${status === "answered" ? "oml-btn3" : "oml-btn2"} oml-sm`}>
                  {t("draftButton", { credits: ctx.price })}
                </PendingButton>
              </ActionForm>
            ) : null}
            {a.fase.tipo === "aguardando" ? (
              <>
                <ActionForm action={approveAction}>
                  <input type="hidden" name="id" value={a.id} />
                  <input type="hidden" name="volta" value={back} />
                  <input type="hidden" name={BUSINESS_PARAM} value={businessId} />
                  <PendingButton className="oml-btn2 oml-sm">
                    {t("approve")}
                  </PendingButton>
                </ActionForm>
                <ActionForm action={rejectAction}>
                  <input type="hidden" name="id" value={a.id} />
                  <input type="hidden" name="volta" value={back} />
                  <input type="hidden" name={BUSINESS_PARAM} value={businessId} />
                  <PendingButton className="oml-btn3 oml-sm">
                    {t("decline")}
                  </PendingButton>
                </ActionForm>
                <Link className="oml-btn3 oml-sm" href={`/app/reviews/queue#${anchor}`}>
                  {t("editDraft")}
                </Link>
              </>
            ) : null}
            {canPublish && a.fase.tipo === "aprovada" ? (
              <ActionForm action={publishGoogleAction} said={t("published")}>
                <input type="hidden" name="id" value={a.id} />
                <input type="hidden" name="texto" value={a.fase.texto} />
                <input type="hidden" name="volta" value={back} />
                <input type="hidden" name={BUSINESS_PARAM} value={businessId} />
                <PendingButton className="oml-btn2 oml-sm">
                  {t("publishGoogle")}
                </PendingButton>
              </ActionForm>
            ) : null}
          </div>
        </WriterOnly>
      </div>
    </li>
  );
}
