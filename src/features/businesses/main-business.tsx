"use client";

import { useTranslations } from "next-intl";
import Link from "next/link";
import { useState, useTransition } from "react";

import type { BusinessesResult } from "@/features/businesses/actions";

export function PrimaryPicker({
  options,
  atual,
  swap,
  podeEditar,
  comGoogle,
}: {
  options: Array<{ id: string; nome: string; cidade: string | null }>;
  atual: string;
  swap: (profileId: string) => Promise<BusinessesResult>;
  podeEditar: boolean;
  comGoogle: boolean;
}) {
  const t = useTranslations("app.empresas");
  const [error, setError] = useState(false);
  const [pending, start] = useTransition();
  if (options.length < 2 && !comGoogle) return null;
  return (
    <div className="biz-picker-main" data-businesses="main">
      {options.length > 1 ? (
        <>
          <label htmlFor="emp-principal">{t("pickerLabel")}</label>
          <select
            id="emp-principal"
            className="oml-in"
            value={atual}
            disabled={!podeEditar || pending}
            onChange={(e) =>
              start(async () => {
                const r = await swap(e.target.value);
                setError(!r.ok);
              })
            }
          >
            {options.map((o) => (
              <option key={o.id} value={o.id}>
                {o.cidade ? `${o.nome} · ${o.cidade}` : o.nome}
              </option>
            ))}
          </select>
        </>
      ) : null}
      {comGoogle ? <Link href="/app/connections/businesses">{t("pickerManage")}</Link> : null}
      {error ? <span role="status">{t("pickerError")}</span> : null}
    </div>
  );
}
