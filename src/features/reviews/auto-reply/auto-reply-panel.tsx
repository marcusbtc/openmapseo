import Link from "next/link";
import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";

import type { Translate } from "@/features/health/types";
import { LocalTime } from "@/ui/app/local-time";
import { AskManager, OpenOnly } from "@/ui/app/opens";
import { ActionForm, PendingButton } from "@/ui/state/action-form";

import type { AutoReplyOverview, AutoReplySetting } from "./auto-reply";
import type { AutoReplyReason, AutoReplyStatus } from "./auto-reply-model";
import { turnOffAutoReplyAction, turnOnAutoReplyAction } from "../inbox/inbox-actions";
import styles from "../inbox/inbox.module.css";

type Active = AutoReplySetting & { state: Exclude<AutoReplyStatus, { status: "off" }> };

const isActive = (setting: AutoReplySetting): setting is Active => setting.state.status !== "off";

const FIX_PAGE: Partial<Record<AutoReplyReason, string>> = { google_access: "/app/connections", no_credits: "/app/credits" };

function TurnOnFields({ price, back, children }: { price: number; back: string; children: ReactNode }) {
  return (
    <>
      <input type="hidden" name="back" value={back} />
      <input type="hidden" name="expected" value={price} />
      {children}
    </>
  );
}

function Reason({ reason, price, t }: { reason: AutoReplyReason; price: number; t: Translate }) {
  const page = FIX_PAGE[reason];
  return (
    <span className="oml-s oml-warn" data-auto-reply-reason={reason}>
      {t(`reasons.${reason}`, { price })}{" "}
      {page ? (
        <OpenOnly to={page} instead={<AskManager />}>
          <Link href={page}>{t(`fix.${reason}`)}</Link>
        </OpenOnly>
      ) : null}
    </span>
  );
}

function ActiveProfile({ setting, price, canEdit, back, t }: { setting: Active; price: number; canEdit: boolean; back: string; t: Translate }) {
  const { state } = setting;
  const blocked = state.status === "blocked";
  return (
    <li className={`oml-row ${styles.syncItem}`} data-auto-reply-profile={state.status}>
      <div className={`oml-col ${styles.replyProfile}`}>
        <span className="oml-row">
          <strong>{setting.name}</strong>
          <span className="oml-tag">{t(blocked ? "paused" : "on")}</span>
        </span>
        <span className="oml-s">
          {t("since")} <LocalTime iso={state.since.toISOString()} />
          {setting.waiting > 0 ? ` · ${t("waiting", { n: setting.waiting })}` : null}
        </span>
        {blocked ? <Reason reason={state.reason} price={price} t={t} /> : null}
      </div>
      {canEdit ? (
        <div className={`oml-row ${styles.buttons}`}>
          {blocked && state.reason === "price_changed" ? (
            <ActionForm action={turnOnAutoReplyAction}>
              <TurnOnFields price={price} back={back}>
                <input type="hidden" name="profile" value={setting.profileId} />
                <input type="hidden" name="confirm" value="yes" />
              </TurnOnFields>
              <PendingButton className="oml-btn2 oml-sm">{t("acceptPrice", { credits: price })}</PendingButton>
            </ActionForm>
          ) : null}
          <ActionForm action={turnOffAutoReplyAction}>
            <input type="hidden" name="back" value={back} />
            <input type="hidden" name="profile" value={setting.profileId} />
            <PendingButton className="oml-btn3 oml-sm">
              {t("turnOff")}
              <span className={styles.sr}> {setting.name}</span>
            </PendingButton>
          </ActionForm>
        </div>
      ) : null}
    </li>
  );
}

function TurnOnForm({ offered, selected, price, back, t }: { offered: readonly AutoReplySetting[]; selected: string | null; price: number; back: string; t: Translate }) {
  return (
    <ActionForm action={turnOnAutoReplyAction} className={`oml-row ${styles.replyForm}`} data-auto-reply-turn-on="">
      <TurnOnFields price={price} back={back}>
        <label className="oml-lb">
          {t("profile")}
          <select className="oml-in" name="profile" defaultValue={offered.find((setting) => setting.profileId === selected)?.profileId ?? offered[0]?.profileId}>
            {offered.map((setting) => (
              <option key={setting.profileId} value={setting.profileId}>
                {setting.name}
              </option>
            ))}
          </select>
        </label>
        <label className={`${styles.target} ${styles.replyConfirm}`}>
          <input className={styles.check} type="checkbox" name="confirm" value="yes" required />
          <span>{t("confirm", { credits: price })}</span>
        </label>
      </TurnOnFields>
      <PendingButton className="oml-btn2">{t("turnOn", { credits: price })}</PendingButton>
    </ActionForm>
  );
}

export async function AutoReplyPanel({
  overview,
  canEdit,
  aiOn,
  back,
  selected,
  saved,
}: {
  overview: AutoReplyOverview;
  canEdit: boolean;
  aiOn: boolean;
  back: string;
  selected: string | null;
  saved: "on" | "off" | null;
}) {
  const t = (await getTranslations("app.reviewsInbox.autoReply")) as unknown as Translate;
  const { price, perRun, withinHours, settings } = overview;
  const active = settings.filter(isActive);
  const offered = settings.filter((setting) => !isActive(setting));
  return (
    <section className={`oml-col ${styles.replyPanel}`} aria-labelledby="auto-reply-title" data-auto-reply-panel="">
      <div className={`oml-col ${styles.replyIntro}`}>
        <h2 id="auto-reply-title" className="oml-h3">
          {t("title")}
        </h2>
        <p className="oml-s">{t("lede")}</p>
        <p className="oml-s" data-auto-reply-cost="">
          {t("cost", { credits: price, max: perRun })}
        </p>
        <p className="oml-hint">{withinHours === null ? t("timingOff") : t("timing", { hours: withinHours })}</p>
      </div>
      {saved ? (
        <p className="oml-s oml-ok" role="status">
          {t(saved === "on" ? "savedOn" : "savedOff")}
        </p>
      ) : null}
      {active.length ? (
        <ul className={styles.syncList} aria-label={t("listLabel")}>
          {active.map((setting) => (
            <ActiveProfile key={setting.profileId} setting={setting} price={price} canEdit={canEdit} back={back} t={t} />
          ))}
        </ul>
      ) : null}
      {!aiOn ? <p className="oml-s">{t("noAi")}</p> : null}
      {aiOn && canEdit && offered.length ? <TurnOnForm offered={offered} selected={selected} price={price} back={back} t={t} /> : null}
      {!canEdit && !active.length ? <p className="oml-s">{t("off")}</p> : null}
    </section>
  );
}
