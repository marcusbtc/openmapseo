"use client";

import { useState, useTransition } from "react";

import { saveTrackingAction } from "@/features/tracking/actions";

export type ScheduleTexts = {
  titulo: string;
  lede: string;
  desligado: string;
  semanal: string;
  mensal: string;
  weeklyCost: string | null;
  monthlyCost: string | null;
  situacao: string;
  saving: string;
  salvo: string;
  turnedOff: string;
  roleError: string;
  erroSemPerfil: string;
  erro: string;
  soDono: string;
};

type Choice = "desligado" | "semanal" | "mensal";

export function TrackingSchedule({
  profileId,
  t,
  tipo,
  atual,
  palavra,
  tamanho,
  podeEditar,
}: {
  profileId: string;
  t: ScheduleTexts;
  tipo: "grade" | "saude";
  atual: Choice;
  palavra?: string;
  tamanho?: number;
  podeEditar: boolean;
}) {
  const [choice, setChoice] = useState<Choice>(atual);
  const [pending, begin] = useTransition();
  const [notice, setNotice] = useState<{ tom: "ok" | "erro"; texto: string } | null>(null);
  const options: Array<{ valor: Choice; rotulo: string }> = [
    { valor: "desligado", rotulo: t.desligado },
    { valor: "semanal", rotulo: t.semanal },
    { valor: "mensal", rotulo: t.mensal },
  ];

  function choose(value: Choice) {
    if (!podeEditar || value === choice) return;
    const before = choice;
    setChoice(value);
    setNotice(null);
    begin(async () => {
      let r: Awaited<ReturnType<typeof saveTrackingAction>>;
      try {
        r = await saveTrackingAction({ profileId, tipo, frequencia: value, palavra, tamanho });
      } catch {
        setChoice(before);
        setNotice({ tom: "erro", texto: t.erro });
        return;
      }
      if (r.ok) {
        setNotice({ tom: "ok", texto: value === "desligado" ? t.turnedOff : t.salvo });
        return;
      }
      setChoice(before);
      setNotice({ tom: "erro", texto: r.codigo === "papel" ? t.roleError : r.codigo === "sem_perfil" ? t.erroSemPerfil : t.erro });
    });
  }

  const cost = choice === "semanal" ? t.weeklyCost : choice === "mensal" ? t.monthlyCost : null;

  return (
    <div className="tracking" data-tracking={tipo}>
      <p className="oml-s tracking-text">{t.lede}</p>
      <div className="tracking-control">
        <div className="oml-seg" role="group" aria-label={t.titulo} aria-busy={pending}>
          {options.map((o) => (
            <button key={o.valor} type="button" aria-pressed={choice === o.valor} disabled={!podeEditar || pending} onClick={() => choose(o.valor)}>
              {o.rotulo}
            </button>
          ))}
        </div>
        {cost ? <p className="oml-s tracking-cost">{cost}</p> : null}
        {t.situacao && choice === atual && atual !== "desligado" ? <p className="oml-s tracking-status">{t.situacao}</p> : null}
        {!podeEditar ? <p className="oml-s tracking-status">{t.soDono}</p> : null}
        {pending ? (
          <p className="oml-s" role="status">
            {t.saving}
          </p>
        ) : notice ? (
          <p className={notice.tom === "ok" ? "oml-s oml-ok" : "oml-s oml-bad"} role="status">
            {notice.texto}
          </p>
        ) : null}
      </div>
    </div>
  );
}
