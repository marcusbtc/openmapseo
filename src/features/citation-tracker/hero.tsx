import { ArrowUpRight } from "lucide-react";
import type { getTranslations } from "next-intl/server";

import { kitText, type Kit, type Progress } from "@/features/citation-tracker/model";
import type { TrackerRow } from "@/features/citation-tracker/store";
import { CopyButton } from "@/ui/app/copy-button";

type TrackerTexts = Awaited<ReturnType<typeof getTranslations<"app.citationTracker">>>;

const FIELDS = ["name", "address", "phone", "website", "categories", "hours", "description"] as const;

function KitCard({ kit, t }: { kit: Kit; t: TrackerTexts }) {
  const labels = { name: t("name"), address: t("address"), phone: t("phone"), website: t("website"), categories: t("categories"), hours: t("hours"), description: t("description") };
  const values: Record<(typeof FIELDS)[number], string | null> = { ...kit, categories: kit.categories.join(", ") || null, hours: kit.hours.join("\n") || null };
  return (
    <section className="ct-kit" aria-labelledby="ct-kit">
      <div className="ct-kit-head">
        <h2 className="oml-h2" id="ct-kit">
          {t("kitTitle")}
        </h2>
        <CopyButton text={kitText(kit, labels)} label={t("copyAll")} />
      </div>
      <dl className="ct-kit-list">
        {FIELDS.map((field) => (
          <div key={field}>
            <dt>{labels[field]}</dt>
            <dd data-field-name={field}>{values[field] ?? <span className="ct-kit-missing">{t("missing")}</span>}</dd>
            {values[field] ? <CopyButton text={values[field]} label={t("copyField", { field: labels[field] })} iconOnly /> : null}
          </div>
        ))}
      </dl>
      {!kit.description || !kit.hours.length ? <p className="oml-s">{t("fromGoogle")}</p> : null}
    </section>
  );
}

export function BuildHero({ kit, progress, next, t }: { kit: Kit; progress: Progress; next: TrackerRow | null; t: TrackerTexts }) {
  const parts = [
    ["live", progress.live],
    ["submitted", progress.submitted],
    ["needs_fix", progress.needsFix],
    ["todo", progress.todo],
  ] as const;
  return (
    <section className="ct-hero" aria-labelledby="ct-progress">
      <div className="ct-panel">
        <p className="ct-score">
          {progress.live}
          <span>{t("scoreOf", { total: progress.total })}</span>
        </p>
        <h2 className="ct-score-text" id="ct-progress">
          {t("scoreText")}
        </h2>
        <span className="ct-bar" role="img" aria-label={t("progressLabel", { percent: progress.percent })}>
          {parts.map(([status, n]) => (n ? <i key={status} data-status={status} style={{ flexGrow: n }} /> : null))}
        </span>
        <dl className="ct-counts">
          {parts.map(([status, n]) => (
            <div key={status} data-status={status}>
              <dt>{t(`legend.${status}`)}</dt>
              <dd>{n}</dd>
            </div>
          ))}
        </dl>
        {next ? (
          <a className="oml-btn ct-next" href={next.signupUrl} target="_blank" rel="noopener noreferrer nofollow">
            {t("addNext", { name: next.name })}
            <ArrowUpRight size={15} strokeWidth={2} aria-hidden="true" />
          </a>
        ) : null}
      </div>
      <KitCard kit={kit} t={t} />
    </section>
  );
}
