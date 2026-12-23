import { ChevronRight, Compass, FileBarChart2, Grid3X3, MessageSquare, Search, TrendingUp, Users } from "lucide-react";

import { sortForGoal } from "@/features/onboarding/plan";
import type { Goal } from "@/features/onboarding/quiz";
import type { Translate } from "@/features/health/types";
import Link from "@/ui/app/link";

const QUICK_TOOLS = [
  { href: "/app/grid", titleKey: "quickGrid", bodyKey: "quickGridBody", Icon: Grid3X3 },
  { href: "/app/leads", titleKey: "quickLeads", bodyKey: "quickLeadsBody", Icon: Search },
  { href: "/app/competitors", titleKey: "quickCompetitors", bodyKey: "quickCompetitorsBody", Icon: Users },
  { href: "/app/reports", titleKey: "quickReports", bodyKey: "quickReportsBody", Icon: FileBarChart2 },
  { href: "/app/reviews", titleKey: "quickReviews", bodyKey: "quickReviewsBody", Icon: MessageSquare },
  { href: "/app/keywords", titleKey: "quickKeywords", bodyKey: "quickKeywordsBody", Icon: TrendingUp },
] as const;

export function QuickTools({ t, goal }: { t: Translate; goal: Goal | null }) {
  return (
    <section className="oml-card in-quick" aria-labelledby="in-quick-h">
      <div className="oml-col in-tight">
        <h2 id="in-quick-h" className="oml-h2 oml-section-title">
          <span className="oml-section-icon" aria-hidden="true">
            <Compass size={15} strokeWidth={1.8} />
          </span>
          {t("quickToolsTitle")}
        </h2>
        <p className="oml-s">{t("quickToolsSub")}</p>
      </div>
      <ul className="in-quick-list">
        {sortForGoal<(typeof QUICK_TOOLS)[number]>(QUICK_TOOLS, goal).map(({ href, titleKey, bodyKey, Icon: ToolIcon }) => (
          <li key={href}>
            <Link className="in-quick-link" href={href}>
              <span className="in-quick-icon" aria-hidden="true">
                <ToolIcon size={16} strokeWidth={1.75} />
              </span>
              <span className="in-quick-text">
                <span className="in-quick-title">{t(titleKey)}</span>
                <span className="in-quick-body">{t(bodyKey)}</span>
              </span>
              <ChevronRight className="in-quick-chevron" size={16} strokeWidth={1.75} aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
