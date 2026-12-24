"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { withBusiness } from "@/features/businesses/address";
import { useCurrentBusiness } from "@/features/businesses/business-context";
import type { Center } from "@/features/grid/lattice";
import type { GridLevel } from "@/features/grid/model";
import { planFrom, planRequest, type PlanState } from "@/features/grid/plan/plan";
import { foldKey } from "@/features/keywords/types";

import { campaignPreviewAction, saveCampaignAction, type PreviewResult } from "./actions";
import type { CampaignSetup } from "./campaign-form-setup";
import { KEYWORDS_MAX, readKeywords } from "./keywords";

export type CampaignFormState = ReturnType<typeof useCampaignForm>;

export function useCampaignForm({ t, initial, profiles, place }: CampaignSetup) {
  const router = useRouter();
  const { current } = useCurrentBusiness();
  const [pending, begin] = useTransition();
  const [profileId, setProfileId] = useState(initial.profileId);
  const [where, setWhere] = useState<PreviewResult>(place);
  const [loadingMap, setLoadingMap] = useState(false);
  const [keywordsText, setKeywordsText] = useState(initial.keywords.join("\n"));
  const [state, setState] = useState<PlanState>(() => planFrom(initial.size, initial.spacing, initial.pins));
  const [level, setLevel] = useState<GridLevel>(initial.level);
  const [gridCenter, setGridCenter] = useState<Center | null>(initial.center);
  const [frequency, setFrequency] = useState(initial.frequency);
  const [weekday, setWeekday] = useState(initial.weekday);
  const [hour, setHour] = useState(initial.hour);
  const [runNow, setRunNow] = useState(!initial.id);
  const [error, setError] = useState<string | null>(null);
  const inactive = profiles.find((p) => p.id === profileId)?.inactive === true;

  if (!initial.id && profileId !== initial.profileId) {
    setProfileId(initial.profileId);
    setWhere(place);
    setGridCenter(null);
  }

  const keywords = readKeywords(keywordsText);
  const request = planRequest(state);

  function toggleKeyword(keyword: string) {
    const key = foldKey(keyword);
    const current = readKeywords(keywordsText);
    const next = current.some((k) => foldKey(k) === key) ? current.filter((k) => foldKey(k) !== key) : [...current, keyword];
    setKeywordsText(next.join("\n"));
  }

  function pickProfile(id: string) {
    setProfileId(id);
    setGridCenter(null);
    setLoadingMap(true);
    campaignPreviewAction(id)
      .then(setWhere)
      .catch(() => setWhere({ position: null, address: null, city: null }))
      .finally(() => setLoadingMap(false));
  }

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (keywords.length === 0) {
      setError(t.errors.keywords ?? t.errors.falhou!);
      return;
    }
    if (keywords.length > KEYWORDS_MAX) {
      setError(t.errors.too_many_keywords ?? t.errors.falhou!);
      return;
    }
    begin(async () => {
      let result: Awaited<ReturnType<typeof saveCampaignAction>>;
      try {
        result = await saveCampaignAction({
          id: initial.id,
          profileId,
          keywords: keywords.join("\n"),
          size: request.tamanho,
          pins: request.pins,
          spacingKm: request.spacingKm,
          level,
          frequency,
          weekday,
          hour,
          timeZone: initial.timeZone,
          language: initial.language,
          center: gridCenter,
          runNow: !initial.id && runNow,
        });
      } catch {
        setError(t.errors.falhou!);
        return;
      }
      if (result.ok) {
        router.push(withBusiness("/app/grid/scheduled", inactive ? (current?.id ?? null) : profileId));
        router.refresh();
        return;
      }
      setError(t.errors[result.codigo] ?? t.errors.falhou!);
    });
  }

  return {
    pending,
    profileId,
    inactive,
    where,
    loadingMap,
    keywordsText,
    setKeywordsText,
    keywords,
    state,
    setState,
    level,
    setLevel,
    gridCenter,
    setGridCenter,
    frequency,
    setFrequency,
    weekday,
    setWeekday,
    hour,
    setHour,
    runNow,
    setRunNow,
    error,
    toggleKeyword,
    pickProfile,
    submit,
  };
}
