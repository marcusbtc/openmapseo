"use client";

import { useState } from "react";

import { saveTrackingAction } from "@/features/tracking/actions";
import { useWork } from "@/ui/state/use-work";

export type ScheduleTexts = {
  title: string;
  lede: string;
  off: string;
  weekly: string;
  monthly: string;
  weeklyCost: string | null;
  monthlyCost: string | null;
  status: string;
  saving: string;
  saved: string;
  turnedOff: string;
  roleError: string;
  errorNoProfile: string;
  error: string;
  ownerOnly: string;
};

type Choice = "desligado" | "semanal" | "mensal";

export function TrackingSchedule({
  profileId,
  t,
  type,
  current,
  keyword,
  size,
  canEdit,
}: {
  profileId: string;
  t: ScheduleTexts;
  type: "grade" | "saude";
  current: Choice;
  keyword?: string;
  size?: number;
  canEdit: boolean;
}) {
  const [choice, setChoice] = useState<Choice>(current);
  const [pending, begin] = useWork();
  const [notice, setNotice] = useState<{ tone: "ok" | "erro"; text: string } | null>(null);
  const options: Array<{ value: Choice; label: string }> = [
    { value: "desligado", label: t.off },
    { value: "semanal", label: t.weekly },
    { value: "mensal", label: t.monthly },
  ];

  function choose(value: Choice) {
    if (!canEdit || value === choice) return;
    const before = choice;
    setChoice(value);
    setNotice(null);
    begin(async () => {
      let r: Awaited<ReturnType<typeof saveTrackingAction>>;
      try {
        r = await saveTrackingAction({ profileId, type, frequency: value, keyword, size });
      } catch {
        setChoice(before);
        setNotice({ tone: "erro", text: t.error });
        return;
      }
      if (r.ok) {
        setNotice({ tone: "ok", text: value === "desligado" ? t.turnedOff : t.saved });
        return;
      }
      setChoice(before);
      setNotice({ tone: "erro", text: r.code === "papel" ? t.roleError : r.code === "sem_perfil" ? t.errorNoProfile : t.error });
    });
  }

  const cost = choice === "semanal" ? t.weeklyCost : choice === "mensal" ? t.monthlyCost : null;

  return (
    <div className="tracking" data-tracking={type}>
      <p className="oml-s tracking-text">{t.lede}</p>
      <div className="tracking-control">
        <div className="oml-seg" role="group" aria-label={t.title} aria-busy={pending}>
          {options.map((o) => (
            <button key={o.value} type="button" aria-pressed={choice === o.value} disabled={!canEdit || pending} onClick={() => choose(o.value)}>
              {o.label}
            </button>
          ))}
        </div>
        {cost ? <p className="oml-s tracking-cost">{cost}</p> : null}
        {t.status && choice === current && current !== "desligado" ? <p className="oml-s tracking-status">{t.status}</p> : null}
        {!canEdit ? <p className="oml-s tracking-status">{t.ownerOnly}</p> : null}
        {pending ? (
          <p className="oml-s" role="status">
            {t.saving}
          </p>
        ) : notice ? (
          <p className={notice.tone === "ok" ? "oml-s oml-ok" : "oml-s oml-bad"} role="status">
            {notice.text}
          </p>
        ) : null}
      </div>
    </div>
  );
}
