import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";

const STEPS = ["collect", "searches", "position"] as const;

export async function FirstList({ form }: { form: ReactNode }) {
  const t = await getTranslations("app.keywordLists");
  return (
    <div className="oml-g2" data-keyword-list-first="">
      <section className="oml-card" aria-labelledby="kl-how">
        <h2 id="kl-how" className="oml-h2">
          {t("howTitle")}
        </h2>
        <ol className="kl-how">
          {STEPS.map((step, i) => (
            <li key={step}>
              <span className="oml-pin" aria-hidden="true">
                {i + 1}
              </span>
              <span className="oml-col kl-how-text">
                <strong className="oml-h3">{t(`how.${step}.title`)}</strong>
                <span className="oml-p">{t(`how.${step}.text`)}</span>
              </span>
            </li>
          ))}
        </ol>
      </section>
      <section className="oml-card" aria-labelledby="kl-first">
        <h2 id="kl-first" className="oml-h2">
          {t(form ? "firstTitle" : "listsTitle")}
        </h2>
        {form ?? <p className="oml-p">{t("listsEmpty")}</p>}
      </section>
    </div>
  );
}
