import type { Translate } from "@/features/health/types";
import { LocalTime } from "@/ui/app/local-time";

import type { AutoProgress } from "./auto-reply-model";
import styles from "../inbox/inbox.module.css";

export function AutoReplyTag({ auto, t }: { auto: AutoProgress; t: Translate }) {
  return auto.step === "published" ? <span className="oml-tag">{t("autoReply.tag")}</span> : null;
}

export function AutoReplyNote({ auto, shown, t }: { auto: AutoProgress; shown: string | null; t: Translate }) {
  if (auto.step === "none" || (auto.step === "held" && auto.reason === "person")) return null;
  if (auto.step === "working") {
    return (
      <p className="oml-s" data-auto-reply="working">
        {t("autoReply.working")}
      </p>
    );
  }
  if (auto.step === "held") {
    return (
      <p className="oml-s" data-auto-reply="held">
        {t("autoReply.held", { reason: t(`autoReply.heldReasons.${auto.reason}`) })}
      </p>
    );
  }
  return (
    <>
      <p className="oml-s" data-auto-reply="published">
        {t("autoReply.sentAt")} <LocalTime iso={auto.at.toISOString()} />
      </p>
      {auto.text === shown ? null : (
        <div className="oml-soft">
          <span className="oml-s">{t("autoReply.sentText")}</span>
          <p className={styles.reply}>{auto.text}</p>
        </div>
      )}
    </>
  );
}
