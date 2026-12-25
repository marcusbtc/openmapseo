"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";

import { WhenBilling } from "@/features/billing/when-billing";
import { advanceEngine, startEngine } from "@/features/engines/actions";

export type PanelTexts = {
  run: string;
  confirmTitle: string;
  confirmText: string;
  confirm: string;
  cancel: string;
  running: string;
  failed: string;
  noCredits: string;
  notConfigured: string;
  badTarget: string;
  priceChanged: string;
  retry: string;
  balance: string;
};

type Phase = { tipo: "parado" } | { tipo: "confirmar"; chave: string } | { tipo: "rodando"; id: string } | { tipo: "erro"; texto: string };

function newKey() {
  return crypto.randomUUID().replace(/-/g, "");
}

export function EnginePanel({ motor, params, custo, saldo, rodando, texts, quiet = false }: { motor: string; params: Record<string, string>; custo: number; saldo: number; rodando: string | null; texts: PanelTexts; quiet?: boolean }) {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>(rodando ? { tipo: "rodando", id: rodando } : { tipo: "parado" });
  const [pending, begin] = useTransition();
  const keyRef = useRef<string | null>(null);
  const swap = (t: string) => t.replace("{n}", String(custo)).replace("{balance}", String(saldo));

  useEffect(() => {
    if (phase.tipo !== "rodando") return;
    let live = true;
    const step = async () => {
      const r = await advanceEngine(phase.id);
      if (!live) return;
      if (r.status === "pronta") router.refresh();
      else if (r.status === "falhou") setPhase({ tipo: "erro", texto: swap(texts.failed) });
    };
    const clock = setInterval(step, 5000);
    void step();
    return () => {
      live = false;
      clearInterval(clock);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  const confirm = (key: string) =>
    begin(async () => {
      let r: Awaited<ReturnType<typeof startEngine>>;
      try {
        r = await startEngine(motor, params, key, custo);
      } catch {
        setPhase({ tipo: "erro", texto: texts.retry });
        return;
      }
      if (r.ok) {
        keyRef.current = null;
        if (r.status === "pronta") router.refresh();
        else if (r.status === "rodando") setPhase({ tipo: "rodando", id: r.id });
        else setPhase({ tipo: "erro", texto: swap(texts.failed) });
        return;
      }
      const text =
        r.codigo === "saldo" ? swap(texts.noCredits) : r.codigo === "config" ? texts.notConfigured : r.codigo === "confirmar" ? texts.priceChanged : texts.badTarget;
      setPhase({ tipo: "erro", texto: text });
    });

  if (phase.tipo === "rodando") {
    return (
      <p className="cx-engine-state" role="status" aria-live="polite">
        <span className="cx-engine-spinning" aria-hidden="true" /> {texts.running}
      </p>
    );
  }
  if (phase.tipo === "confirmar") {
    return (
      <div className="cx-engine-confirm" role="alertdialog" aria-labelledby="motor-confirmar-titulo">
        <p id="motor-confirmar-titulo" className="cx-engine-confirm-title">
          {swap(texts.confirmTitle)}
        </p>
        <p>{swap(texts.confirmText)}</p>
        <div className="cx-engine-buttons">
          <button type="button" className="oml-btn" disabled={pending} aria-busy={pending} onClick={() => confirm(phase.chave)} data-engine-confirm="">
            {swap(texts.confirm)}
          </button>
          <button type="button" className="oml-btn3" disabled={pending} onClick={() => setPhase({ tipo: "parado" })}>
            {texts.cancel}
          </button>
        </div>
      </div>
    );
  }
  return (
    <>
      {phase.tipo === "erro" ? (
        <p className="oml-notice" data-tone="bad" role="alert">
          {phase.texto}
        </p>
      ) : null}
      <div className="cx-engine-buttons">
        <button
          type="button"
          className={quiet ? "cx-engine-quiet" : "oml-btn"}
          data-engine-run=""
          onClick={() => {
            keyRef.current = keyRef.current ?? newKey();
            setPhase({ tipo: "confirmar", chave: keyRef.current });
          }}
        >
          {swap(texts.run)}
        </button>
        {quiet ? null : (
          <WhenBilling uses="data">
            <p className="cx-engine-balance">{texts.balance}</p>
          </WhenBilling>
        )}
      </div>
    </>
  );
}
