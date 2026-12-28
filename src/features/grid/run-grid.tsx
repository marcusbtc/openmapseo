"use client";

import Link from "@/ui/app/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { WhenBilling } from "@/features/credits/when-billing";
import { withBusiness } from "@/ui/app/business-address";
import { watchGridAction, type GridActionResult } from "@/features/grid/actions";
import type { SpacingMeters } from "@/features/grid/lattice";
import { LEVEL_DEPTH, type GridLevel } from "@/features/grid/model";
import type { PlanRequest, ScanEvent } from "@/features/grid/plan/plan";
import { LevelChoice, SizeMenu, SpacingChoice, type LevelOption, type SpacingOption } from "@/features/grid/plan/shape-controls";
import { readPoints } from "@/features/grid/point-stream";
import { PURCHASE_PATH } from "@/features/credits/purchase-path";
import { KeywordSuggestions, type SuggestConfig } from "@/features/keyword-suggestions/chips";
import { fill } from "@/platform/i18n/fill";
import { useWork } from "@/ui/state/use-work";

export type { LevelOption, SpacingOption };

export type RunTexts = {
  keyword: string;
  size: string;
  sizeValue: string;
  spacing: string;
  credits: string;
  cost: string;
  balance: string;
  run: string;
  runPins: string;
  runPin: string;
  running: string;
  done: string;
  repeated: string;
  errBalance: string;
  errNoAccess: string;
  errApi: string;
  errDropped: string;
  errNotFound: string;
  errOtherProfile: string;
  errNoLocation: string;
  errInvalid: string;
  errNoProfile: string;
  errBusy: string;
  errNoPermission: string;
  errCenterFar: string;
  topUp: string;
  addCredits?: string;
  levelTitle: string;
};

function newKey(): string {
  return `g${crypto.randomUUID().replace(/-/g, "")}`;
}

type RunPlan = {
  size: number;
  spacing: SpacingMeters;
  request: PlanRequest;
  count: number;
  onSize: (size: number) => void;
  onSpacing: (spacing: SpacingMeters) => void;
  onScan?: (event: ScanEvent) => void;
};

export type RunGridProps = {
  profileId: string;
  t: RunTexts;
  keyword: string;
  size: number;
  spacing: SpacingMeters;
  sizes: readonly number[];
  spacings: readonly SpacingOption[];
  levels: readonly LevelOption[];
  regularText?: string;
  balance: number;
  plan?: RunPlan;
  suggest?: SuggestConfig;
};

export function RunGrid({ profileId, t, keyword: initialKeyword, size: initialSize, spacing: initialSpacing, sizes, spacings, levels, regularText = "", balance, plan, suggest }: RunGridProps) {
  const router = useRouter();
  const [scanning, setScanning] = useState(false);
  const [opening, open] = useWork();
  const pending = scanning || opening;
  const [keyword, setKeyword] = useState(initialKeyword);
  const [ownSize, setOwnSize] = useState(initialSize);
  const [ownSpacing, setOwnSpacing] = useState<SpacingMeters>(initialSpacing);
  const [notice, setNotice] = useState<{ tone: "ok" | "erro"; text: string; balance?: boolean } | null>(null);
  const key = useRef<string | null>(null);
  const onScreen = useRef(false);
  useEffect(() => {
    onScreen.current = true;
    return () => {
      onScreen.current = false;
    };
  }, []);
  const [level, setLevel] = useState<GridLevel>(levels[0].id);
  const size = plan?.size ?? ownSize;
  const spacing = plan?.spacing ?? ownSpacing;
  const chosenSpacing = spacings.find((option) => option.meters === spacing) ?? spacings[0]!;
  const request: PlanRequest = plan?.request ?? { size, spacingKm: spacing / 1000 };
  const count = plan?.count ?? size * size;
  const chosen = levels.find((option) => option.id === level) ?? levels[0];
  const cost = chosen.costByCount[count] ?? 0;
  const regularCost = chosen.regularByCount?.[count] ?? cost;
  const lowBalance = balance < cost;
  const sizeText = fill(t.sizeValue, { n: size, step: chosenSpacing.km });

  function pickSize(n: number) {
    setOwnSize(n);
    plan?.onSize(n);
  }

  function pickSpacing(meters: SpacingMeters) {
    setOwnSpacing(meters);
    plan?.onSpacing(meters);
  }

  async function scan(used: string): Promise<GridActionResult | null> {
    try {
      const { points, result } = await watchGridAction({ profileId, keyword, key: used, level, ...request });
      const reading = readPoints(points, (point) => plan?.onScan?.({ kind: "arrived", point, size: request.size, depth: LEVEL_DEPTH[level] })).catch(() => undefined);
      const answer = await result;
      await reading;
      return answer;
    } catch {
      return null;
    }
  }

  function showScan() {
    open(() => {
      if (onScreen.current) router.push(withBusiness("/app/grid", profileId));
      router.refresh();
    });
  }

  async function run(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!keyword.trim()) {
      setNotice({ tone: "erro", text: t.errInvalid });
      return;
    }
    key.current ??= newKey();
    setNotice(null);
    setScanning(true);
    plan?.onScan?.({ kind: "started" });
    const r = await scan(key.current);
    setScanning(false);
    plan?.onScan?.({ kind: r?.ok ? "done" : "failed" });
    if (!r) {
      setNotice({ tone: "erro", text: t.errDropped });
      return;
    }
    key.current = null;
    if (r.ok) {
      setNotice({ tone: "ok", text: r.repeated ? t.repeated : t.done });
      showScan();
      return;
    }
    const texts: Record<string, string> = {
      sem_acesso: t.errNoAccess,
      nao_achou: t.errNotFound,
      outro_perfil: t.errOtherProfile,
      sem_local: t.errNoLocation,
      invalido: t.errInvalid,
      sem_perfil: t.errNoProfile,
      em_andamento: t.errBusy,
      sem_permissao: t.errNoPermission,
      center_too_far: t.errCenterFar,
    };
    if (r.codigo === "saldo") setNotice({ tone: "erro", text: fill(t.errBalance, { balance: r.balance, requested: r.request }), balance: true });
    else setNotice({ tone: "erro", text: texts[r.codigo] ?? t.errApi });
  }

  return (
    <form className="gr-form" onSubmit={run} aria-busy={pending} data-grid="run-form">
      <input type="hidden" name="n" value={request.size} />
      <input type="hidden" name="spacing" value={request.spacingKm} />
      <input type="hidden" name="pins" value={request.pins ? JSON.stringify(request.pins) : ""} />
      <label className="oml-lb gr-field gr-field--keyword">
        {t.keyword}
        <input className="oml-in" name="q" value={keyword} onChange={(e) => setKeyword(e.target.value)} maxLength={80} autoComplete="off" required disabled={pending} />
      </label>
      {suggest ? <KeywordSuggestions config={suggest} picked={[keyword]} onPick={setKeyword} disabled={pending} /> : null}
      <SizeMenu label={t.size} sizes={sizes} size={size} sizeText={sizeText} disabled={pending} onPick={pickSize} />
      <SpacingChoice label={t.spacing} spacings={spacings} spacing={spacing} disabled={pending} onPick={pickSpacing} />
      <div className="oml-row gr-run">
        <button className="oml-btn" type="submit" disabled={pending} data-grid="run" data-pins={count}>
          {pending ? t.running : count === 1 ? t.runPin : fill(t.runPins, { n: count })}
        </button>
        <WhenBilling uses="data">
          <p className="oml-s gr-cost" data-grid="cost" data-cost={cost}>
            <span className="gr-sr">{t.cost}: </span>
            <span className="gr-cost-pill">{fill(t.credits, { n: cost })}</span>
            {cost < regularCost && regularText ? <span className="gr-regular-pill">{fill(regularText, { n: regularCost })}</span> : null}
            <span className="gr-balance" data-low={lowBalance ? "true" : undefined}>
              {fill(t.balance, { balance })}
            </span>
            {lowBalance ? (
              <Link className="gr-add-credits" href={PURCHASE_PATH}>
                {t.addCredits ?? t.topUp}
              </Link>
            ) : null}
          </p>
        </WhenBilling>
      </div>
      <LevelChoice title={t.levelTitle} levels={levels} level={level} disabled={pending} onPick={setLevel} />
      {notice ? (
        <p className="oml-notice oml-inline gr-notice" data-tone={notice.tone === "erro" ? "bad" : "ok"} role="status">
          {notice.text} {notice.balance ? <Link href={PURCHASE_PATH}>{t.topUp}</Link> : null}
        </p>
      ) : null}
    </form>
  );
}
