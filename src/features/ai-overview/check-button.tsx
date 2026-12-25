"use client";

import { Bot, Play, Search, Sparkles } from "lucide-react";
import { WhenBilling } from "@/features/credits/when-billing";
import type { Discount } from "@/platform/selling/discount";
import { engineRunCost } from "@/features/ai-overview/engine-cost";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useRef, useState, useTransition } from "react";

import { verifyAiOverviewAction, type VerifyActionResult } from "@/features/ai-overview/actions";
import { clearSearches, MAX_SEARCHES, MAX_SEARCH_LENGTH, AI_ENGINES, AI_COUNTRIES, type MotorIa, type AiCountry } from "@/features/ai-overview/read";
import { BoardPreview } from "@/features/ai-overview/board-preview";
import { PURCHASE_PATH } from "@/features/credits/purchase-path";

function newKey(): string {
  return `v${crypto.randomUUID().replace(/-/g, "")}`;
}

function EngineIcon({ engine }: { engine: MotorIa }) {
  const props = { size: 15, strokeWidth: 1.85, "aria-hidden": true as const };
  if (engine === "google") return <Search {...props} />;
  if (engine === "chatgpt") return <Bot {...props} />;
  return <Sparkles {...props} />;
}

function EnginePicker({ engines, enginePrice, toggle }: { engines: MotorIa[]; enginePrice: Record<MotorIa, number>; toggle: (engine: MotorIa) => void }) {
  const t = useTranslations("app.aiOverview");
  return (
    <fieldset className="oml-lb">
      <legend>{t("enginesLabel")}</legend>
      <div className="cx-tool-marks">
        {AI_ENGINES.map((m) => (
          <label key={m} className="cx-engine-pill" data-checked={engines.includes(m) ? "true" : undefined}>
            <input type="checkbox" checked={engines.includes(m)} onChange={() => toggle(m)} />
            <EngineIcon engine={m} />
            <span>{t("engineLine", { engine: t(`engines.${m}`), credits: enginePrice[m] })}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function CountryPicker({ country, choose }: { country: AiCountry; choose: (country: AiCountry) => void }) {
  const t = useTranslations("app.aiOverview");
  return (
    <details className="oml-fold oml-fold-line">
      <summary>{t(`countries.${country}`)}</summary>
      <label className="oml-lb">
        {t("countryLabel")}
        <select
          className="oml-in"
          value={country}
          onChange={(e) => choose(e.target.value as AiCountry)}
        >
          {(Object.keys(AI_COUNTRIES) as AiCountry[]).map((p) => (
            <option key={p} value={p}>
              {t(`countries.${p}`)}
            </option>
          ))}
        </select>
      </label>
    </details>
  );
}

type Notice = { tom: "ok" | "erro"; texto: string; saldo?: boolean };

export function VerifyAi({
  profileId,
  initialSearches,
  initialEngines,
  initialCountry,
  enginePrice,
  discount = null,
  saldo: balance,
  configured,
  previewFor,
}: {
  profileId: string;
  initialSearches: string[];
  initialEngines: MotorIa[];
  initialCountry: AiCountry;
  enginePrice: Record<MotorIa, number>;
  discount?: Discount | null;
  saldo: number;
  configured: boolean;
  previewFor?: string;
}) {
  const t = useTranslations("app.aiOverview");
  const [text, setText] = useState(initialSearches.join("\n"));
  const [engines, setEngines] = useState<MotorIa[]>(initialEngines.length ? initialEngines : [...AI_ENGINES]);
  const [country, setCountry] = useState<AiCountry>(initialCountry);
  const [pending, begin] = useTransition();
  const [notice, setNotice] = useState<Notice | null>(null);
  const key = useRef<string | null>(null);

  const searches = clearSearches(text.split("\n"));
  const cost = engineRunCost(searches.length, engines, enginePrice, discount);
  const can = configured && searches.length > 0 && engines.length > 0 && !pending;

  function toggle(m: MotorIa) {
    key.current = null;
    setEngines((current) => (current.includes(m) ? current.filter((x) => x !== m) : AI_ENGINES.filter((x) => x === m || current.includes(x))));
  }

  function message(r: VerifyActionResult): Notice {
    if (r.ok) {
      if (r.repetida) return { tom: "ok", texto: t("doneRepeated") };
      const base = t("done", { done: r.feitas, cited: r.citado, credits: r.charged });
      return { tom: "ok", texto: r.falharam > 0 ? `${base} ${t("donePartial", { failed: r.falharam })}` : base };
    }
    switch (r.codigo) {
      case "saldo":
        return { tom: "erro", texto: t("errorBalance", { balance: r.saldo, cost: r.custo }), saldo: true };
      case "confirmar":
        return { tom: "erro", texto: t("errorPrice", { cost: r.custo }) };
      case "sem_acesso":
        return { tom: "erro", texto: t("errorNoAccess") };
      case "sem_buscas":
        return { tom: "erro", texto: t("errorNoSearches") };
      case "sem_motor":
        return { tom: "erro", texto: t("errorNoEngine") };
      case "sem_perfil":
        return { tom: "erro", texto: t("errorNoProfile") };
      case "invalido":
        return { tom: "erro", texto: t("errorInvalid") };
      default:
        return { tom: "erro", texto: t("errorApi") };
    }
  }

  function run() {
    if (!can) return;
    key.current ??= newKey();
    const used = key.current;
    setNotice(null);
    begin(async () => {
      let r: VerifyActionResult;
      try {
        r = await verifyAiOverviewAction({ profileId, buscas: searches, motores: engines, pais: country, chave: used, confirmedCost: cost });
      } catch {
        setNotice({ tom: "erro", texto: t("errorApi") });
        return;
      }
      key.current = null;
      setNotice(message(r));
    });
  }

  const form = (
    <div className="oml-form">
      {!configured ? (
        <p className="oml-notice" data-tone="warn" role="note">
          {t("errorNoAccess")}
        </p>
      ) : null}
      <label className="oml-lb">
        {t("searchesLabel")}
        <textarea
          className="oml-in"
          rows={Math.min(MAX_SEARCHES, Math.max(3, searches.length + 1))}
          maxLength={(MAX_SEARCH_LENGTH + 1) * MAX_SEARCHES * 2}
          placeholder={t("searchesPlaceholder")}
          value={text}
          onChange={(e) => {
            key.current = null;
            setText(e.target.value);
          }}
        />
        <span className="oml-hint">{t("formLede", { max: MAX_SEARCHES })}</span>
      </label>
      <EnginePicker engines={engines} enginePrice={enginePrice} toggle={toggle} />
      <CountryPicker
        country={country}
        choose={(next) => {
          key.current = null;
          setCountry(next);
        }}
      />
      <div className="cx-tool-run">
        <button type="button" className="oml-btn" onClick={run} disabled={!can} aria-busy={pending}>
          {pending ? null : <Play size={14} strokeWidth={2} aria-hidden="true" />}
          <span>{pending ? t("running") : cost > 0 ? t("runPriced", { credits: cost }) : t("run")}</span>
        </button>
        <WhenBilling uses="data">
          <p className="oml-s">
            {t("cost", { searches: searches.length, engines: engines.length, cost: cost })} · {t("balance", { balance })}
          </p>
        </WhenBilling>
      </div>
      {pending ? <p className="oml-s">{t("runningNote")}</p> : null}
      {notice ? (
        <p className={notice.tom === "ok" ? "oml-p oml-ok" : "oml-p oml-bad cx-report-error"} role="status">
          {notice.texto}{" "}
          {notice.saldo ? <Link href={PURCHASE_PATH}>{t("topUp")}</Link> : null}
        </p>
      ) : null}
    </div>
  );

  if (previewFor === undefined) return form;
  return (
    <div className="ai-start">
      <section className="oml-card" aria-labelledby="ai-start">
        <div className="ai-title">
          <h2 id="ai-start" className="oml-h2">
            {t("startTitle")}
          </h2>
          <p className="oml-p">{t("startText")}</p>
        </div>
        {form}
      </section>
      <BoardPreview business={previewFor} searches={searches} engines={engines} />
    </div>
  );
}
