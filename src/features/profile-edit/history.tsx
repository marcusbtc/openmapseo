import { getLocale, getTranslations } from "next-intl/server";

import { dateFormatter } from "@/platform/i18n/dates";
import { changedAttributeLines, editLines, FIELD_ATTR } from "./model";
import { listProfileEdits } from "./service";

export async function ProfileEditHistory({ accountId, profileId, folded = true }: { accountId: string; profileId: string; folded?: boolean }) {
  const [edits, t, locale] = await Promise.all([listProfileEdits(accountId, profileId), getTranslations("app.profileEdit"), getLocale()]);
  const when = dateFormatter(locale, { dateStyle: "medium", timeStyle: "short" });
  const body = edits.length ? (
    <ul className="oml-col pe-history" data-profile-edit-history="">
      {edits.map((e) => {
        const changed = e.field === "attributes" ? changedAttributeLines(e.before, e.after, new Map(), { yes: t("yes"), no: t("no") }) : { before: editLines(e.field, e.before), after: editLines(e.field, e.after) };
        const before = changed.before.join(", ") || t("empty");
        const after = changed.after.join(", ") || t("empty");
        return (
          <li key={e.id} className="oml-col pe-history-item" data-field={FIELD_ATTR[e.field]} data-via={e.via}>
            <p className="oml-p">{t("historyLine", { field: t(`field.${e.field}`), by: e.actor, when: when.format(e.at) })}</p>
            <p className="oml-s">{t("historyChange", { before, after })}</p>
            {e.via === "api" ? <p className="oml-s">{t("historyApi")}</p> : null}
          </li>
        );
      })}
    </ul>
  ) : (
    <p className="oml-s">{t("historyEmpty")}</p>
  );
  if (!folded) {
    return (
      <section className="oml-card pe-card" aria-labelledby="profile-edit-history" data-profile="edit-history">
        <h2 id="profile-edit-history" className="oml-h3">
          {t("historyTitle")}
        </h2>
        {body}
      </section>
    );
  }
  return (
    <details className="profile-fold" data-profile="edit-history">
      <summary>{t("historyTitle")}</summary>
      <div className="profile-fold-body">{body}</div>
    </details>
  );
}
