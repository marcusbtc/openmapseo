"use client";

import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { ITEM_ATTR } from "@/features/health/fixes";
import Link from "@/ui/app/link";

import { GOOGLE, hrefOf, type NextStep } from "./panel";

function StepLink({ href, children }: { href: string; children: ReactNode }) {
  const Anchor = href.startsWith("/app") ? Link : "a";
  const newTab = href.startsWith("http") ? { target: "_blank", rel: "noopener noreferrer" } : {};
  return (
    <Anchor className="oml-btn" href={href} {...newTab}>
      {children}
    </Anchor>
  );
}

export function NextStepBox({ step, open, busy }: { step: NextStep; open: (() => void) | null; busy: boolean }) {
  const t = useTranslations("app.profile");
  const name = step.kind === "fix" ? ITEM_ATTR[step.item] : step.kind;
  const href = hrefOf(step);
  return (
    <div className="bp-next">
      <p>{t(step.kind === "fix" ? `next.fix.${name}` : `next.${name}`)}</p>
      {href ? <StepLink href={href}>{t(href === GOOGLE ? "openGoogle" : `nextAction.${name}`)}</StepLink> : null}
      {open ? (
        <button type="button" className="oml-btn" onClick={busy ? undefined : open} aria-disabled={busy} aria-busy={busy}>
          {t(busy ? "reading" : `nextAction.${name}`)}
        </button>
      ) : null}
    </div>
  );
}
