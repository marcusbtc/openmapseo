"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";

import { runGridAction, type GridActionResult } from "@/features/grid/actions";
import { CENTER_REACH_KM } from "@/features/grid/grid-center";

type Refusal = Exclude<Extract<GridActionResult, { ok: false }>["codigo"], "saldo">;

const REFUSALS = {
  sem_acesso: "errNoAccess",
  nao_achou: "errNotFound",
  outro_perfil: "errOtherProfile",
  sem_local: "errNoLocation",
  invalido: "errInvalid",
  sem_perfil: "errNoProfile",
  em_andamento: "errBusy",
  sem_permissao: "errNoPermission",
  center_too_far: "errCenterFar",
} as const satisfies Partial<Record<Refusal, string>>;

export function useMapReading({ businessId, size, spacingKm }: { businessId: string; size: number; spacingKm: number }) {
  const grid = useTranslations("app.grid");
  const router = useRouter();
  const [problem, setProblem] = useState<string | null>(null);
  const [reading, begin] = useTransition();
  const attempt = useRef<{ keyword: string; key: string } | null>(null);

  function read(keyword: string) {
    setProblem(null);
    if (attempt.current?.keyword !== keyword) attempt.current = { keyword, key: `g${crypto.randomUUID().replaceAll("-", "")}` };
    const { key } = attempt.current;
    begin(async () => {
      const result = await runGridAction({ profileId: businessId, palavra: keyword, tamanho: size, spacingKm, chave: key }).catch(() => null);
      if (!result) {
        setProblem(grid("errDropped"));
        return;
      }
      attempt.current = null;
      if (result.ok) {
        router.refresh();
        return;
      }
      if (result.codigo === "saldo") setProblem(grid("errBalance", { balance: result.saldo, requested: result.pedido }));
      else setProblem(grid(result.codigo in REFUSALS ? REFUSALS[result.codigo as keyof typeof REFUSALS] : "errApi", { km: CENTER_REACH_KM }));
    });
  }

  return { read, reading, problem };
}
