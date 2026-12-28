"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { runRecommendationsAction } from "./actions";
import { useWork } from "@/ui/state/use-work";

export type RunButtonTexts = { label: string; running: string; errors: Record<string, string> };

export function RunRecommendations({ profileId, texts }: { profileId: string; texts: RunButtonTexts }) {
  const router = useRouter();
  const [pending, begin] = useWork();
  const [error, setError] = useState<string | null>(null);
  const run = () =>
    begin(async () => {
      const key = `rec-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
      const done = await runRecommendationsAction(profileId, key).catch(() => ({ ok: false as const, code: "ai" as const }));
      if (!done.ok) return setError(texts.errors[done.code] ?? texts.errors.ai ?? null);
      setError(null);
      router.refresh();
    });
  return (
    <div className="oml-col rc-run">
      <div className="oml-row">
        <button type="button" className="oml-btn2" onClick={run} disabled={pending} aria-busy={pending} data-recommendations-run="">
          {pending ? texts.running : texts.label}
        </button>
      </div>
      {error ? (
        <p className="oml-notice" data-tone="warn" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
