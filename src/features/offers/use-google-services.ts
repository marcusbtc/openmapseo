"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { readGoogleServices, prepareGoogleServicesSubmit, saveGoogleListing, type PreviewBusiness } from "@/features/profile/google-listing-actions";
import type { OfferKind } from "@/features/offers/model";
import type { GoogleService } from "@/platform/google-business/listing";
import { useWork } from "@/ui/state/use-work";

export type GoogleOffers = { type: "desconectado" | "caiu" | "conectado" | "sem_vinculo"; business: { id: string; name: string } | null } | null;

export type Delivery = { newServices: GoogleService[]; services: GoogleService[]; signature: string; structuredCount: number; business: PreviewBusiness };

export type GoogleServices = ReturnType<typeof useGoogleServices>;

export function useGoogleServices({ type, sample, google, canStore }: { type: OfferKind; sample: boolean; google: GoogleOffers; canStore: boolean }) {
  const t = useTranslations("app.ofertas");
  const router = useRouter();
  const [delivery, setDelivery] = useState<Delivery | null>(null);
  const [googleNotice, setGoogleNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [googleBusy, startGoogle] = useWork();
  const business = google?.business ?? null;
  const withGoogle = type === "services" && !sample && google?.type === "conectado" && business !== null && canStore;
  const showGoogle = type === "services" || sample;
  const googleError = (code: string) => (t.has(`erroGoogle.${code}`) ? t(`erroGoogle.${code}`) : t("erroGoogle.indisponivel"));

  function readFromGoogle() {
    setGoogleNotice(null);
    setDelivery(null);
    startGoogle(async () => {
      if (!business) return;
      const r = await readGoogleServices(business.id).catch(() => ({ ok: false as const, error: "indisponivel" as const }));
      if (!r.ok) return setGoogleNotice({ ok: false, text: googleError(r.error) });
      setGoogleNotice({ ok: true, text: t("readDone", { added: r.added, total: r.onGoogle }) });
      router.refresh();
    });
  }

  function prepareSubmit() {
    setGoogleNotice(null);
    startGoogle(async () => {
      if (!business) return;
      const r = await prepareGoogleServicesSubmit(business.id).catch(() => ({ ok: false as const, error: "indisponivel" as const }));
      if (!r.ok) {
        setDelivery(null);
        if (r.error === "nada") router.refresh();
        return setGoogleNotice({ ok: r.error === "nada", text: googleError(r.error) });
      }
      setDelivery({ newServices: r.newServices, services: r.services, signature: r.signature, structuredCount: r.structuredCount, business: r.business });
    });
  }

  function confirmSend(e: Delivery) {
    startGoogle(async () => {
      const r = await saveGoogleListing(e.business.id, e.business.local, { servicos: e.services }, e.signature, true).catch(() => ({ ok: false as const, error: "indisponivel" as const }));
      if (!r.ok) return setGoogleNotice({ ok: false, text: googleError(r.error) });
      setDelivery(null);
      setGoogleNotice({ ok: true, text: t("sendDone", { n: e.newServices.length }) });
      router.refresh();
    });
  }

  return { showGoogle, withGoogle, delivery, setDelivery, googleNotice, googleBusy, readFromGoogle, prepareSubmit, confirmSend };
}
