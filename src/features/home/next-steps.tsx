import { Coins, MessageSquare, Pencil } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { PURCHASE_PATH } from "@/features/credits/purchase-path";
import type { IdItem } from "@/features/health/health";
import Link from "@/ui/app/link";

import type { Step } from "./dashboard-model";

export const FIXES = {
  reivindicado: { text: "claim", action: "open", href: "/app/health" },
  categoria: { text: "categories", action: "review", href: "/app/profile#categories" },
  descricao: { text: "description", action: "write", href: "/app/profile" },
  telefone: { text: "phone", action: "add", href: "/app/profile" },
  site: { text: "website", action: "add", href: "/app/profile" },
  horario: { text: "hours", action: "complete", href: "/app/profile" },
  endereco: { text: "address", action: "complete", href: "/app/profile" },
  capa: { text: "cover", action: "add", href: "/app/profile" },
  fotos: { text: "photos", action: "add", href: "/app/profile" },
  servicos: { text: "services", action: "complete", href: "/app/services" },
  atributos: { text: "attributes", action: "complete", href: "/app/profile" },
} as const satisfies Record<IdItem, { text: string; action: string; href: string }>;

const ICONS = { reviews: MessageSquare, credits: Coins, fix: Pencil } as const;

export async function NextSteps({ steps, canWrite, ago }: { steps: Step[]; canWrite: boolean; ago: (date: Date) => string }) {
  const t = await getTranslations("app.dashboard");
  if (!steps.length) return null;
  const textOf = (step: Step) => {
    if (step.kind === "reviews") return { title: t("stepReviews", { n: step.waiting.count }), body: t("stepReviewsBody", { n: step.waiting.count, ago: ago(step.waiting.oldest) }), action: t("stepReviewsAction"), href: "/app/reviews" };
    if (step.kind === "credits") return { title: t("stepCredits"), body: t("stepCreditsBody"), action: t("stepCreditsAction"), href: PURCHASE_PATH };
    const { text, action, href } = FIXES[step.item];
    return { title: t(`fix.${text}`), body: t("fixBody", { points: step.points, score: step.score }), action: t(`fixAction.${action}`), href };
  };
  return (
    <section className="oml-card oml-compact" aria-labelledby="db-steps-title">
      <h2 id="db-steps-title" className="oml-h2">
        {t("stepsTitle")}
      </h2>
      <ul>
        {steps.map((step) => {
          const { title, body, action: write, href } = textOf(step);
          const action = canWrite ? write : t("stepSee");
          const Icon = ICONS[step.kind];
          return (
            <li key={title} className="db-step">
              <span className="db-step-icon" data-kind={step.kind} aria-hidden="true">
                <Icon size={16} />
              </span>
              <span className="db-step-text">
                <strong>{title}</strong>
                <span className="oml-s">{body}</span>
              </span>
              <Link className="oml-btn2" href={href} aria-label={`${action}: ${title}`}>
                {action}
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
