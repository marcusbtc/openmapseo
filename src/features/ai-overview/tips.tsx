import { Lightbulb } from "lucide-react";
import type { getTranslations } from "next-intl/server";

import Link from "@/ui/app/link";

type T = Awaited<ReturnType<typeof getTranslations<"app.aiOverview">>>;

const TIPS = [
  { id: "prices", href: "/app/profile" },
  { id: "words", href: "/app/keywords" },
  { id: "reviews", href: "/app/reviews" },
  { id: "posts", href: "/app/posts" },
] as const;

export function Tips({ t }: { t: T }) {
  return (
    <section className="oml-card" aria-labelledby="ia-dicas">
      <h2 id="ia-dicas" className="oml-h3 oml-section-title">
        <span className="oml-section-icon" aria-hidden="true">
          <Lightbulb size={15} strokeWidth={1.85} />
        </span>
        <span>{t("tipsTitle")}</span>
      </h2>
      <ul className="cx-report-list">
        {TIPS.map((d) => (
          <li key={d.id} className="oml-li">
            <div className="oml-col cx-report-text">
              <span>{t(`tips.${d.id}.title`)}</span>
              <span className="oml-s">{t(`tips.${d.id}.text`)}</span>
            </div>
            <Link href={d.href} className="oml-btn3 oml-sm cx-report-link">
              {t(`tips.${d.id}.action`)}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
