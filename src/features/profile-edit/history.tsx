import { getLocale, getTranslations } from "next-intl/server";

import { dateFormatter } from "@/platform/i18n/dates";
import { displayLines } from "@/platform/google-business/location-fields";

import { FIELD_ATTR } from "./model";
import { listProfileEdits } from "./service";

export async function ProfileEditHistory({ accountId, profileId, folded = true }: { accountId: string; profileId: string; folded?: boolean }) {
  const [edits, t, locale] = await Promise.all([listProfileEdits(accountId, profileId), getTranslations("app.profileEdit"), getLocale()]);
  const when = dateFormatter(locale, { dateStyle: "medium", timeStyle: "short" });
  const body = edits.length ? (
    <ul className="oml-col pe-history" data-profile-edit-history="">
      {edits.map((e) => {
        const before = displayLines(e.field, e.before).join(", ") || t("empty");
        const after = displayLines(e.field, e.after).join(", ") || t("empty");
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
