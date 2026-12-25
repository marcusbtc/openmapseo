import { getTranslations } from "next-intl/server";

import type { HostedState } from "@/platform/hosted/state";
import Link from "@/ui/app/link";

import { problemToShow } from "./problem";

export async function HostedNotice({ state, admin }: { state: HostedState; admin: boolean }) {
  const problem = problemToShow(state);
  if (!problem) return null;
  const t = await getTranslations("app.hosted.shell");
  const ended = problem.kind === "ended";
  return (
    <p className="oml-notice" data-tone={ended ? "bad" : "warn"} role="status" data-hosted-problem={problem.kind}>
      <span>
        {problem.kind === "kept" ? t("kept", { n: problem.credits ?? 0 }) : t(problem.kind)} {ended ? admin ? <Link href="/app/settings">{t("connectAgain")}</Link> : t("askAdmin") : null}
      </span>
    </p>
  );
}
