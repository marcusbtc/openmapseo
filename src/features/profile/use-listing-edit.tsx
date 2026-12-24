"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";

import { prepareGoogleListing, saveGoogleListing, type PreviewBusiness } from "@/features/profile/google-listing-actions";
import type { Edit, EditPart, GoogleListing } from "@/platform/google-business/listing";

import { daysOf, inputOf, type Fields } from "./google-listing-fields";
import { GoogleListingForm } from "./google-listing-form";
import { GoogleListingPreview } from "./google-listing-preview";
import { Window } from "./google-listing-window";

type Phase =
  | { tipo: "parado"; aviso?: string }
  | { tipo: "editando"; campos: Fields; erro?: string }
  | { tipo: "previa"; campos: Fields; edit: Edit; assinatura: string; negocio: PreviewBusiness; erro?: string };

export type ListingEdit = { open: (part: EditPart) => void; notice: string | null; dialog: ReactNode };

export function useListingEdit(ficha: GoogleListing | null, businessId: string): ListingEdit {
  const t = useTranslations("app.fichaGoogle");
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>({ tipo: "parado" });
  const [pending, begin] = useTransition();
  const errorOf = (code: string) => (t.has(`errors.${code}`) ? t(`errors.${code}`) : t("errors.indisponivel"));

  const open = (part: EditPart) => {
    if (!ficha) return;
    const fields: Fields =
      part === "descricao" ? { parte: part, descricao: ficha.descricao } : part === "horario" ? { parte: part, dias: daysOf(ficha.horario) } : { parte: part, servicos: ficha.servicos.map((s) => ({ ...s })) };
    setPhase({ tipo: "editando", campos: fields });
  };

  const viewPreview = (fields: Fields) =>
    begin(async () => {
      const r = await prepareGoogleListing(businessId, inputOf(fields)).catch(() => ({ ok: false as const, erro: "indisponivel" as const }));
      if (!r.ok) return setPhase({ tipo: "editando", campos: fields, erro: errorOf(r.erro) });
      setPhase({ tipo: "previa", campos: fields, edit: r.edit, assinatura: r.assinatura, negocio: r.negocio });
    });

  const send = (f: Extract<Phase, { tipo: "previa" }>) =>
    begin(async () => {
      const r = await saveGoogleListing(f.negocio.id, f.negocio.local, f.edit, f.assinatura, true).catch(() => ({ ok: false as const, erro: "indisponivel" as const }));
      if (!r.ok) return setPhase({ ...f, erro: errorOf(r.erro) });
      setPhase({ tipo: "parado", aviso: t("saved") });
      router.refresh();
    });

  const close = () => {
    if (!pending) setPhase({ tipo: "parado" });
  };

  let window: ReactNode = null;
  if (phase.tipo === "editando") {
    window = <GoogleListingForm campos={phase.campos} erro={phase.erro} pendente={pending} changes={(fields) => setPhase({ tipo: "editando", campos: fields })} previa={viewPreview} close={close} />;
  }
  if (phase.tipo === "previa" && ficha) {
    window = (
      <GoogleListingPreview
        ficha={ficha}
        edit={phase.edit}
        businessName={phase.negocio.nome}
        erro={phase.erro}
        pending={pending}
        send={() => send(phase)}
        back={() => setPhase({ tipo: "editando", campos: phase.campos })}
      />
    );
  }

  return { open, notice: phase.tipo === "parado" ? (phase.aviso ?? null) : null, dialog: window ? <Window close={close}>{window}</Window> : null };
}
