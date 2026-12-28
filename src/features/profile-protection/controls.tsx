"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { WhenBilling } from "@/features/credits/when-billing";
import { useWork } from "@/ui/state/use-work";
import {
  checkAllNowAction,
  checkProtectionNowAction,
  disableProtectionAction,
  enableProtectionAction,
  keepChangeAction,
  restoreChangeAction,
  setAutoRestoreAction,
  type ProtectionActionResult,
} from "./actions";

const KNOWN_ERRORS = new Set(["token", "permissao", "api_desligada", "limite", "recusado", "nao_encontrado", "indisponivel", "no_google", "no_profile", "balance", "busy", "off", "wait", "failed", "role"]);

type Outcome = { tone: "ok" | "bad"; text: string } | null;
type T = ReturnType<typeof useTranslations>;

function failureText(t: T, r: Extract<ProtectionActionResult, { ok: false }>): string {
  if (r.code === "balance" && r.needed !== undefined) return t("noBalance", { needed: r.needed, balance: r.balance ?? 0 });
  if (r.detail) return t("googleSaid", { reason: r.detail });
  return t("actionFailed", { reason: t(`error.${KNOWN_ERRORS.has(r.code) ? r.code : "failed"}`) });
}

function useAction() {
  const router = useRouter();
  const [pending, begin] = useWork();
  const [outcome, setOutcome] = useState<Outcome>(null);
  function run(task: () => Promise<ProtectionActionResult>, onDone: (r: ProtectionActionResult) => Outcome) {
    if (pending) return;
    setOutcome(null);
    begin(async () => {
      let result: ProtectionActionResult;
      try {
        result = await task();
      } catch {
        result = { ok: false, code: "failed" };
      }
      setOutcome(onDone(result));
      router.refresh();
    });
  }
  return { pending, outcome, run };
}

function Status({ outcome }: { outcome: Outcome }) {
  if (!outcome) return null;
  return (
    <p className={`oml-s ${outcome.tone === "ok" ? "oml-ok" : "oml-bad"}`} role="status" data-protection="outcome">
      {outcome.text}
    </p>
  );
}

export function CheckNowButton({ profileId, variant = "primary" }: { profileId?: string; variant?: "primary" | "secondary" }) {
  const t = useTranslations("app.protection");
  const { pending, outcome, run } = useAction();
  return (
    <div className="pp-inline-action">
      <button
        type="button"
        className={variant === "primary" ? "oml-btn oml-sm" : "oml-btn2 oml-sm"}
        disabled={pending}
        aria-busy={pending}
        data-protection="check-now"
        onClick={() => run(() => (profileId ? checkProtectionNowAction(profileId) : checkAllNowAction()), (r) => (r.ok ? { tone: "ok", text: t("checkDone", { n: r.changes ?? 0 }) } : { tone: "bad", text: failureText(t, r) }))}
      >
        {pending ? t("checking") : t("checkNow")}
      </button>
      <Status outcome={outcome} />
    </div>
  );
}

export type EnablePrices = { base: number; auto: number; chargeBase: number; chargeAuto: number; cap: number };

export function EnableForm({ profileId, prices, canEdit, startAuto = false }: { profileId: string; prices: EnablePrices; canEdit: boolean; startAuto?: boolean }) {
  const t = useTranslations("app.protection");
  const [auto, setAuto] = useState(startAuto);
  const { pending, outcome, run } = useAction();
  const charge = auto ? prices.chargeAuto : prices.chargeBase;
  return (
    <div className="pp-enable" data-protection="enable">
      <label className="pp-check">
        <input type="checkbox" checked={auto} disabled={!canEdit || pending} onChange={(e) => setAuto(e.target.checked)} data-protection="auto-restore" />
        <span>
          <span>{t("autoRestore")}</span>
          <span className="oml-hint">{t("autoRestoreHint", { cap: prices.cap, credits: prices.auto, base: prices.base })}</span>
        </span>
      </label>
      <WhenBilling>
        <p className="oml-s" data-protection="charge-note">
          {t("chargeNote", { credits: charge })}
        </p>
      </WhenBilling>
      <div className="oml-row pp-buttons">
        <button
          type="button"
          className="oml-btn"
          disabled={!canEdit || pending}
          aria-busy={pending}
          data-protection="turn-on"
          onClick={() => run(() => enableProtectionAction(profileId, auto), (r) => (r.ok ? null : { tone: "bad", text: failureText(t, r) }))}
        >
          {pending ? t("checking") : charge > 0 ? t("turnOn", { credits: charge }) : t("turnOnFree")}
        </button>
      </div>
      <Status outcome={outcome} />
    </div>
  );
}

export function AutoRestoreToggle({ profileId, on, upgrade }: { profileId: string; on: boolean; upgrade: number }) {
  const t = useTranslations("app.protection");
  const { pending, outcome, run } = useAction();
  const label = on ? t("disableAuto") : upgrade > 0 ? t("enableAutoCost", { credits: upgrade }) : t("enableAuto");
  return (
    <div className="pp-inline-action">
      <button
        type="button"
        className="oml-btn2 oml-sm"
        disabled={pending}
        aria-busy={pending}
        data-protection={on ? "auto-off" : "auto-on"}
        onClick={() => run(() => setAutoRestoreAction(profileId, !on), (r) => (r.ok ? null : { tone: "bad", text: failureText(t, r) }))}
      >
        {pending ? t("keeping") : label}
      </button>
      <Status outcome={outcome} />
    </div>
  );
}

export function TurnOffButton({ profileId, note }: { profileId: string; note: string | null }) {
  const t = useTranslations("app.protection");
  const [confirming, setConfirming] = useState(false);
  const { pending, outcome, run } = useAction();
  if (!confirming) {
    return (
      <button type="button" className="oml-btn3 oml-sm" onClick={() => setConfirming(true)} data-protection="turn-off">
        {t("turnOff")}
      </button>
    );
  }
  return (
    <div className="pp-confirm" role="group" aria-label={t("turnOff")}>
      {note ? <p className="oml-s">{note}</p> : null}
      <div className="oml-row pp-buttons">
        <button type="button" className="oml-btn2 oml-sm pp-danger" disabled={pending} data-protection="confirm-off" onClick={() => run(() => disableProtectionAction(profileId), (r) => (r.ok ? null : { tone: "bad", text: failureText(t, r) }))}>
          {pending ? t("keeping") : t("confirmOff")}
        </button>
        <button type="button" className="oml-btn3 oml-sm" disabled={pending} onClick={() => setConfirming(false)}>
          {t("cancel")}
        </button>
      </div>
      <Status outcome={outcome} />
    </div>
  );
}

export function ChangeActions({ changeId, label }: { changeId: string; label: string }) {
  const t = useTranslations("app.protection");
  const [doing, setDoing] = useState<"keep" | "restore" | null>(null);
  const { pending, outcome, run } = useAction();
  const busy = pending || doing !== null;
  function act(kind: "keep" | "restore") {
    if (busy) return;
    setDoing(kind);
    run(
      () => (kind === "keep" ? keepChangeAction(changeId) : restoreChangeAction(changeId)),
      (r) => {
        setDoing(null);
        if (r.ok) return { tone: "ok", text: r.status === "restored" ? t("restoredOk") : r.status === "kept" ? t("keptOk") : t("alreadyDone") };
        return { tone: "bad", text: failureText(t, r) };
      },
    );
  }
  return (
    <div className="pp-change-actions" role="group" aria-label={label} aria-busy={busy}>
      <div className="oml-row pp-buttons">
        <button type="button" className="oml-btn2 oml-sm" disabled={busy} onClick={() => act("restore")} data-protection="restore">
          {doing === "restore" ? t("restoring") : t("restore")}
        </button>
        <button type="button" className="oml-btn3 oml-sm" disabled={busy} onClick={() => act("keep")} data-protection="keep">
          {doing === "keep" ? t("keeping") : t("keep")}
        </button>
      </div>
      <Status outcome={outcome} />
    </div>
  );
}
