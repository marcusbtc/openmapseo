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
  | { type: "parado"; notice?: string }
  | { type: "editando"; fields: Fields; error?: string }
  | { type: "previa"; fields: Fields; edit: Edit; signature: string; business: PreviewBusiness; error?: string };

export type ListingEdit = { open: (part: EditPart) => void; notice: string | null; dialog: ReactNode };

export function useListingEdit(listing: GoogleListing | null, businessId: string): ListingEdit {
  const t = useTranslations("app.fichaGoogle");
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>({ type: "parado" });
  const [pending, begin] = useTransition();
  const errorOf = (code: string) => (t.has(`errors.${code}`) ? t(`errors.${code}`) : t("errors.indisponivel"));

  const open = (part: EditPart) => {
    if (!listing) return;
    const fields: Fields =
      part === "descricao" ? { part: part, description: listing.description } : part === "horario" ? { part: part, days: daysOf(listing.hours) } : { part: part, services: listing.services.map((s) => ({ ...s })) };
    setPhase({ type: "editando", fields: fields });
  };

  const viewPreview = (fields: Fields) =>
    begin(async () => {
      const r = await prepareGoogleListing(businessId, inputOf(fields)).catch(() => ({ ok: false as const, error: "indisponivel" as const }));
      if (!r.ok) return setPhase({ type: "editando", fields: fields, error: errorOf(r.error) });
      setPhase({ type: "previa", fields: fields, edit: r.edit, signature: r.signature, business: r.business });
    });

  const send = (f: Extract<Phase, { type: "previa" }>) =>
    begin(async () => {
      const r = await saveGoogleListing(f.business.id, f.business.local, f.edit, f.signature, true).catch(() => ({ ok: false as const, error: "indisponivel" as const }));
      if (!r.ok) return setPhase({ ...f, error: errorOf(r.error) });
      setPhase({ type: "parado", notice: t("saved") });
      router.refresh();
    });

  const close = () => {
    if (!pending) setPhase({ type: "parado" });
  };

  let window: ReactNode = null;
  if (phase.type === "editando") {
    window = <GoogleListingForm fields={phase.fields} error={phase.error} pending={pending} changes={(fields) => setPhase({ type: "editando", fields: fields })} preview={viewPreview} close={close} />;
  }
  if (phase.type === "previa" && listing) {
    window = (
      <GoogleListingPreview
        listing={listing}
        edit={phase.edit}
        businessName={phase.business.name}
        error={phase.error}
        pending={pending}
        send={() => send(phase)}
        back={() => setPhase({ type: "editando", fields: phase.fields })}
      />
    );
  }

  return { open, notice: phase.type === "parado" ? (phase.notice ?? null) : null, dialog: window ? <Window close={close}>{window}</Window> : null };
}
