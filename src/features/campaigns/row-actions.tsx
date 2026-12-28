"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import Link from "@/ui/app/link";
import { useWork } from "@/ui/state/use-work";

import { deleteCampaignAction, setCampaignActiveAction } from "./actions";

export type RowActionTexts = { edit: string; pause: string; resume: string; remove: string; confirmRemove: string; keep: string; failed: string; actionsLabel: string };

export function CampaignRowActions({ id, active, t, label }: { id: string; active: boolean; t: RowActionTexts; label: string }) {
  const router = useRouter();
  const [pending, begin] = useWork();
  const [confirming, setConfirming] = useState(false);
  const [failed, setFailed] = useState(false);

  function run(task: () => Promise<{ ok: boolean }>) {
    setFailed(false);
    begin(async () => {
      try {
        const result = await task();
        if (!result.ok) setFailed(true);
      } catch {
        setFailed(true);
      }
      setConfirming(false);
      router.refresh();
    });
  }

  return (
    <div className="cp-actions" role="group" aria-label={`${t.actionsLabel}: ${label}`} aria-busy={pending}>
      {confirming ? (
        <>
          <button type="button" className="oml-btn oml-danger oml-sm" disabled={pending} onClick={() => run(() => deleteCampaignAction(id))} data-campaign="confirm-delete">
            {t.confirmRemove}
          </button>
          <button type="button" className="oml-btn3 oml-sm" disabled={pending} onClick={() => setConfirming(false)}>
            {t.keep}
          </button>
        </>
      ) : (
        <>
          <Link className="oml-btn3 oml-sm" href={`/app/grid/scheduled/${encodeURIComponent(id)}`} data-campaign="edit">
            {t.edit}
          </Link>
          <button type="button" className="oml-btn3 oml-sm" disabled={pending} onClick={() => run(() => setCampaignActiveAction(id, !active))} data-campaign={active ? "pause" : "resume"}>
            {active ? t.pause : t.resume}
          </button>
          <button type="button" className="oml-btn3 oml-sm" disabled={pending} onClick={() => setConfirming(true)} data-campaign="delete">
            {t.remove}
          </button>
        </>
      )}
      {failed ? (
        <span className="oml-s oml-bad" role="status">
          {t.failed}
        </span>
      ) : null}
    </div>
  );
}
