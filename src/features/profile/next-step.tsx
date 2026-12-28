"use client";

import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { ITEM_ATTR } from "@/features/health/fixes";
import Link from "@/ui/app/link";
import { AskManager, OpenOnly } from "@/ui/app/opens";

import { GOOGLE, hrefOf, type NextStep } from "./panel";
import type { BoardEdits } from "./use-board-edits";

function StepLink({ href, children }: { href: string; children: ReactNode }) {
  const Anchor = href.startsWith("/app") ? Link : "a";
  const newTab = href.startsWith("http") ? { target: "_blank", rel: "noopener noreferrer" } : {};
  return (
    <Anchor className="oml-btn" href={href} {...newTab}>
      {children}
    </Anchor>
  );
}

export function NextStepBox({ step, edits }: { step: NextStep; edits: BoardEdits }) {
  const t = useTranslations("app.profile");
  const name = step.kind === "fix" ? ITEM_ATTR[step.item] : step.kind;
  const href = hrefOf(step);
  const item = step.kind === "fix" && edits.can(step.item) ? step.item : null;
  const busy = edits.busy !== null;
  return (
    <div className="bp-next">
      <p>{t(step.kind === "fix" ? `next.fix.${name}` : `next.${name}`)}</p>
      {href ? (
        <OpenOnly to={href} instead={<AskManager className="oml-s" />}>
          <StepLink href={href}>{t(href === GOOGLE ? "openGoogle" : `nextAction.${name}`)}</StepLink>
        </OpenOnly>
      ) : null}
      {item ? (
        <button type="button" className="oml-btn" onClick={busy ? undefined : () => edits.open(item)} aria-disabled={busy} aria-busy={busy}>
          {t(busy ? "reading" : `nextAction.${name}`)}
        </button>
      ) : null}
    </div>
  );
}
