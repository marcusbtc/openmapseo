"use client";

import Link from "@/ui/app/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";

import { WhenBilling } from "@/features/credits/when-billing";
import { withBusiness } from "@/features/businesses/address";
import { runGridAction } from "@/features/grid/actions";
import type { SpacingMeters } from "@/features/grid/lattice";
import type { GridLevel } from "@/features/grid/model";
import type { PlanRequest } from "@/features/grid/plan/plan";
import { LevelChoice, SizeMenu, SpacingChoice, type LevelOption, type SpacingOption } from "@/features/grid/plan/shape-controls";
import { PURCHASE_PATH } from "@/features/credits/purchase-path";
import { KeywordSuggestions, type SuggestConfig } from "@/features/keyword-suggestions/chips";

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

function fill(text: string, values: Record<string, string | number>): string {
  return text.replace(/\{(\w+)\}/g, (integer, key: string) => (key in values ? String(values[key]) : integer));
}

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
  onPending?: (pending: boolean) => void;
};

export type RunGridProps = {
  profileId: string;
  t: RunTexts;
  palavra: string;
  tamanho: number;
  spacing: SpacingMeters;
  sizes: readonly number[];
  spacings: readonly SpacingOption[];
  levels: readonly LevelOption[];
  regularText?: string;
  saldo: number;
  plan?: RunPlan;
  suggest?: SuggestConfig;
};

export function RunGrid({ profileId, t, palavra: initialKeyword, tamanho: initialSize, spacing: initialSpacing, sizes, spacings, levels, regularText = "", saldo, plan, suggest }: RunGridProps) {
  const router = useRouter();
  const [pending, begin] = useTransition();
  const [keyword, setKeyword] = useState(initialKeyword);
  const [ownSize, setOwnSize] = useState(initialSize);
  const [ownSpacing, setOwnSpacing] = useState<SpacingMeters>(initialSpacing);
  const [notice, setNotice] = useState<{ tom: "ok" | "erro"; texto: string; saldo?: boolean } | null>(null);
  const key = useRef<string | null>(null);
  const [level, setLevel] = useState<GridLevel>(levels[0].id);
  const size = plan?.size ?? ownSize;
  const spacing = plan?.spacing ?? ownSpacing;
  const chosenSpacing = spacings.find((option) => option.meters === spacing) ?? spacings[0]!;
  const request: PlanRequest = plan?.request ?? { tamanho: size, spacingKm: spacing / 1000 };
  const count = plan?.count ?? size * size;
  const chosen = levels.find((option) => option.id === level) ?? levels[0];
  const cost = chosen.costByCount[count] ?? 0;
  const regularCost = chosen.regularByCount?.[count] ?? cost;
  const lowBalance = saldo < cost;
  const sizeText = fill(t.sizeValue, { n: size, step: chosenSpacing.km });

  function pickSize(n: number) {
    setOwnSize(n);
    plan?.onSize(n);
  }

  function pickSpacing(meters: SpacingMeters) {
    setOwnSpacing(meters);
    plan?.onSpacing(meters);
  }

  function run(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!keyword.trim()) {
      setNotice({ tom: "erro", texto: t.errInvalid });
      return;
    }
    key.current ??= newKey();
    const used = key.current;
    setNotice(null);
    plan?.onPending?.(true);
    begin(async () => {
      let r: Awaited<ReturnType<typeof runGridAction>>;
      try {
        r = await runGridAction({ profileId, palavra: keyword, chave: used, level, ...request });
      } catch {
        setNotice({ tom: "erro", texto: t.errDropped });
        plan?.onPending?.(false);
        return;
      }
      plan?.onPending?.(false);
      key.current = null;
      if (r.ok) {
        setNotice({ tom: "ok", texto: r.repetida ? t.repeated : t.done });
        router.push(withBusiness("/app/grid", profileId));
        router.refresh();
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
      if (r.codigo === "saldo") setNotice({ tom: "erro", texto: fill(t.errBalance, { balance: r.saldo, requested: r.pedido }), saldo: true });
      else setNotice({ tom: "erro", texto: texts[r.codigo] ?? t.errApi });
    });
  }

  return (
    <form className="gr-form" onSubmit={run} aria-busy={pending} data-grid="run-form">
      <input type="hidden" name="n" value={request.tamanho} />
      <input type="hidden" name="spacing" value={request.spacingKm} />
      <input type="hidden" name="pins" value={request.pins ? JSON.stringify(request.pins) : ""} />
      <label className="oml-lb gr-field gr-field--keyword">
        {t.keyword}
        <input className="oml-in" name="q" value={keyword} onChange={(e) => setKeyword(e.target.value)} maxLength={80} autoComplete="off" required disabled={pending} />
      </label>
      {suggest ? <KeywordSuggestions config={suggest} picked={[keyword]} onPick={setKeyword} disabled={pending} /> : null}
      <SizeMenu label={t.size} sizes={sizes} size={size} sizeText={sizeText} disabled={pending} onPick={pickSize} />
      <SpacingChoice label={t.spacing} spacings={spacings} spacing={spacing} disabled={pending} onPick={pickSpacing} />
      <div className="oml-row">
        <button className="oml-btn" type="submit" disabled={pending} data-grid="run" data-pins={count}>
          {pending ? t.running : count === 1 ? t.runPin : fill(t.runPins, { n: count })}
        </button>
        <WhenBilling uses="data">
          <p className="oml-s gr-cost" data-grid="cost" data-cost={cost}>
            <span className="gr-sr">{t.cost}: </span>
            <span className="gr-cost-pill">{fill(t.credits, { n: cost })}</span>
            {cost < regularCost && regularText ? <span className="gr-regular-pill">{fill(regularText, { n: regularCost })}</span> : null}
            <span className="gr-balance" data-low={lowBalance ? "true" : undefined}>
              {fill(t.balance, { balance: saldo })}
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
        <p className="oml-notice oml-inline gr-notice" data-tone={notice.tom === "erro" ? "bad" : "ok"} role="status">
          {notice.texto} {notice.saldo ? <Link href={PURCHASE_PATH}>{t.topUp}</Link> : null}
        </p>
      ) : null}
    </form>
  );
}
