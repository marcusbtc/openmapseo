import { getTranslations } from "next-intl/server";

import type { Translate } from "@/features/health/types";
import { LocalTime } from "@/ui/app/local-time";
import { ActionForm, PendingButton } from "@/ui/state/action-form";

import { AUTO_SYNC_FREQUENCIES } from "./auto-sync-model";
import type { AutoSyncSetting } from "./auto-sync";
import { saveAutoSyncAction } from "../inbox/inbox-actions";
import styles from "../inbox/inbox.module.css";

export async function AutoSyncPanel({ setting, canEdit, back, saved }: { setting: AutoSyncSetting; canEdit: boolean; back: string; saved: boolean }) {
  const t = (await getTranslations("app.reviewsInbox.auto")) as unknown as Translate;
  return (
    <section className={styles.auto} aria-labelledby="reviews-auto-title" data-auto-sync={setting.frequency}>
      <div className={`oml-col ${styles.autoText}`}>
        <h2 id="reviews-auto-title" className="oml-h3">
          {t("title")}
        </h2>
        <p className="oml-s" data-last-synced="">
          {setting.lastSyncedAt ? (
            <>
              {t("lastSynced")} <LocalTime iso={setting.lastSyncedAt.toISOString()} />
            </>
          ) : (
            t("never")
          )}
        </p>
        <p className="oml-hint">
          {setting.nextRunAt ? (
            <>
              {t("next")} <LocalTime iso={setting.nextRunAt.toISOString()} />
            </>
          ) : (
            t("nextOff")
          )}
        </p>
        <p className="oml-hint">{t("note")}</p>
      </div>
      {canEdit ? (
        <ActionForm action={saveAutoSyncAction} className={`oml-row ${styles.autoForm}`}>
          <input type="hidden" name="back" value={back} />
          <label className="oml-lb">
            {t("label")}
            <select className="oml-in" name="frequency" defaultValue={setting.frequency}>
              {AUTO_SYNC_FREQUENCIES.map((frequency) => (
                <option key={frequency} value={frequency}>
                  {t(`options.${frequency}`)}
                </option>
              ))}
            </select>
          </label>
          <PendingButton className="oml-btn2">{t("save")}</PendingButton>
          {saved ? (
            <span className="oml-s oml-ok" role="status">
              {t("saved")}
            </span>
          ) : null}
        </ActionForm>
      ) : (
        <p className="oml-s">{t(`options.${setting.frequency}`)}</p>
      )}
    </section>
  );
}
