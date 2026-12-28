"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { WhenBilling } from "@/features/credits/when-billing";
import { advanceEngine, startEngine } from "@/features/engines/actions";
import { useWork } from "@/ui/state/use-work";
import { useCanWrite, ViewOnlyNote } from "@/ui/app/writer";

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

type Phase = { type: "parado" } | { type: "confirmar"; key: string } | { type: "rodando"; id: string } | { type: "erro"; text: string };

function newKey() {
  return crypto.randomUUID().replace(/-/g, "");
}

export function EnginePanel({ engine, params, cost, balance, running, texts, quiet = false }: { engine: string; params: Record<string, string>; cost: number; balance: number; running: string | null; texts: PanelTexts; quiet?: boolean }) {
  const canWrite = useCanWrite();
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>(running ? { type: "rodando", id: running } : { type: "parado" });
  const [pending, begin] = useWork();
  const keyRef = useRef<string | null>(null);
  const cancelled = useRef(false);
  const cancel = () => {
    cancelled.current = true;
    setPhase({ type: "parado" });
  };
  const swap = (t: string) => t.replace("{n}", String(cost)).replace("{balance}", String(balance));

  useEffect(() => {
    if (phase.type !== "rodando") return;
    let live = true;
    const step = async () => {
      const r = await advanceEngine(phase.id);
      if (!live) return;
      if (r.status === "pronta") router.refresh();
      else if (r.status === "falhou") setPhase({ type: "erro", text: swap(texts.failed) });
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
        r = await startEngine(engine, params, key, cost);
      } catch {
        setPhase({ type: "erro", text: texts.retry });
        return;
      }
      if (r.ok) {
        keyRef.current = null;
        if (r.status === "pronta") router.refresh();
        else if (r.status === "rodando") setPhase({ type: "rodando", id: r.id });
        else setPhase({ type: "erro", text: swap(texts.failed) });
        return;
      }
      const text =
        r.codigo === "saldo" ? swap(texts.noCredits) : r.codigo === "config" ? texts.notConfigured : r.codigo === "confirmar" ? texts.priceChanged : texts.badTarget;
      setPhase({ type: "erro", text });
    });

  if (phase.type === "rodando") {
    return (
      <p className="cx-engine-state" role="status" aria-live="polite">
        <span className="cx-engine-spinning" aria-hidden="true" /> {texts.running}
      </p>
    );
  }
  if (phase.type === "confirmar") {
    return (
      <div className="cx-engine-confirm" role="alertdialog" aria-labelledby="motor-confirmar-titulo" onKeyDown={(event) => (event.key === "Escape" && !pending ? cancel() : undefined)}>
        <p id="motor-confirmar-titulo" className="cx-engine-confirm-title">
          {swap(texts.confirmTitle)}
        </p>
        <p>{swap(texts.confirmText)}</p>
        <div className="cx-engine-buttons">
          <button type="button" className="oml-btn" autoFocus disabled={pending} aria-busy={pending} onClick={() => confirm(phase.key)} data-engine-confirm="">
            {swap(texts.confirm)}
          </button>
          <button type="button" className="oml-btn3" disabled={pending} onClick={cancel}>
            {texts.cancel}
          </button>
        </div>
      </div>
    );
  }
  if (!canWrite) return quiet ? null : <ViewOnlyNote />;
  return (
    <>
      {phase.type === "erro" ? (
        <p className="oml-notice" data-tone="bad" role="alert">
          {phase.text}
        </p>
      ) : null}
      <div className="cx-engine-buttons">
        <button
          type="button"
          className={quiet ? "cx-engine-quiet" : "oml-btn"}
          data-engine-run=""
          ref={(button) => {
            if (button && cancelled.current) button.focus();
            cancelled.current = false;
          }}
          onClick={() => {
            keyRef.current = keyRef.current ?? newKey();
            setPhase({ type: "confirmar", key: keyRef.current });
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
