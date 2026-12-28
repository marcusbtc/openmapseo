import { BUSINESS_PARAM } from "@/ui/app/business-address";
import { ActionForm, PendingButton } from "@/ui/state/action-form";

import { fill, type KeywordTexts } from "./copy";
import type { SearchFormValues } from "./search-form";
import type { RelatedKeywords } from "./types";

export const MORE_FAILURES = ["balance", "provider", "place"] as const;
export type MoreFailure = (typeof MORE_FAILURES)[number];
const FAILURE_TEXT: Record<MoreFailure, string> = { balance: "errorBalance", provider: "errorProvider", place: "errorCountry" };

const SENT_FIELDS = ["market", "country", "service", "synonyms", "neighborhoods"] as const;

function Outcome({ related, paid, t, nf }: { related: RelatedKeywords; paid: boolean; t: KeywordTexts; nf: Intl.NumberFormat }) {
  const text = related.refunded ? [t.moreFew, paid ? t.moreRefunded : ""].join(" ").trim() : t.moreDone;
  return (
    <p className="oml-notice" data-keywords-more={related.refunded ? "few" : "done"} role="status">
      {fill(text, { n: nf.format(related.terms.length) })}
    </p>
  );
}

export function MoreKeywords({
  values,
  related,
  failure,
  credits,
  balance,
  texts: t,
  locale,
  action,
  businessId,
}: {
  values: SearchFormValues;
  related: RelatedKeywords | null;
  failure: MoreFailure | null;
  credits: number;
  balance: number;
  texts: KeywordTexts;
  locale: string;
  action: (form: FormData) => Promise<void>;
  businessId: string | null;
}) {
  const nf = new Intl.NumberFormat(locale);
  const paid = credits > 0;
  if (related) return <Outcome related={related} paid={paid} t={t} nf={nf} />;
  return (
    <ActionForm className="oml-card keywords-more" action={action} aria-label={t.moreTitle} data-keywords-more="offer">
      {businessId ? <input type="hidden" name={BUSINESS_PARAM} value={businessId} /> : null}
      {SENT_FIELDS.map((name) => (
        <input key={name} type="hidden" name={name} value={values[name]} />
      ))}
      <div className="keywords-more-text">
        <h3 className="oml-h3">{t.moreTitle}</h3>
        <p className="oml-p">{t.moreText}</p>
        <p className="oml-s">{paid ? `${t.moreCost} ${fill(t.balance, { balance: nf.format(balance) })}` : t.moreOwnKey}</p>
      </div>
      <PendingButton className="oml-btn2 pk-submit" pendingLabel={t.moreSearching}>
        {paid ? fill(t.moreButton, { credits: nf.format(credits) }) : t.moreButtonFree}
      </PendingButton>
      {failure ? (
        <p className="oml-notice keywords-more-failure" data-tone="bad" role="alert">
          {t[FAILURE_TEXT[failure]]}
        </p>
      ) : null}
    </ActionForm>
  );
}
