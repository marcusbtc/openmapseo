"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { readGoogleServices, prepareGoogleServicesSubmit, saveGoogleListing, type PreviewBusiness } from "@/features/profile/google-listing-actions";
import type { OfferKind } from "@/features/offers/model";
import type { GoogleService } from "@/platform/google-business/listing";

export type GoogleOffers = { tipo: "desconectado" | "caiu" | "conectado" | "sem_vinculo"; negocio: { id: string; nome: string } | null } | null;

export type Delivery = { novos: GoogleService[]; servicos: GoogleService[]; assinatura: string; estruturados: number; negocio: PreviewBusiness };

export type GoogleServices = ReturnType<typeof useGoogleServices>;

export function useGoogleServices({ tipo, exemplo, google, canStore }: { tipo: OfferKind; exemplo: boolean; google: GoogleOffers; canStore: boolean }) {
  const t = useTranslations("app.ofertas");
  const router = useRouter();
  const [delivery, setDelivery] = useState<Delivery | null>(null);
  const [googleNotice, setGoogleNotice] = useState<{ ok: boolean; texto: string } | null>(null);
  const [googleBusy, startGoogle] = useTransition();
  const business = google?.negocio ?? null;
  const comGoogle = tipo === "services" && !exemplo && google?.tipo === "conectado" && business !== null && canStore;
  const showGoogle = tipo === "services" || exemplo;
  const googleError = (code: string) => (t.has(`erroGoogle.${code}`) ? t(`erroGoogle.${code}`) : t("erroGoogle.indisponivel"));

  function readFromGoogle() {
    setGoogleNotice(null);
    setDelivery(null);
    startGoogle(async () => {
      if (!business) return;
      const r = await readGoogleServices(business.id).catch(() => ({ ok: false as const, erro: "indisponivel" as const }));
      if (!r.ok) return setGoogleNotice({ ok: false, texto: googleError(r.erro) });
      setGoogleNotice({ ok: true, texto: t("readDone", { added: r.added, total: r.onGoogle }) });
      router.refresh();
    });
  }

  function prepareSubmit() {
    setGoogleNotice(null);
    startGoogle(async () => {
      if (!business) return;
      const r = await prepareGoogleServicesSubmit(business.id).catch(() => ({ ok: false as const, erro: "indisponivel" as const }));
      if (!r.ok) {
        setDelivery(null);
        if (r.erro === "nada") router.refresh();
        return setGoogleNotice({ ok: r.erro === "nada", texto: googleError(r.erro) });
      }
      setDelivery({ novos: r.novos, servicos: r.servicos, assinatura: r.assinatura, estruturados: r.estruturados, negocio: r.negocio });
    });
  }

  function confirmSend(e: Delivery) {
    startGoogle(async () => {
      const r = await saveGoogleListing(e.negocio.id, e.negocio.local, { servicos: e.servicos }, e.assinatura, true).catch(() => ({ ok: false as const, erro: "indisponivel" as const }));
      if (!r.ok) return setGoogleNotice({ ok: false, texto: googleError(r.erro) });
      setDelivery(null);
      setGoogleNotice({ ok: true, texto: t("sendDone", { n: e.novos.length }) });
      router.refresh();
    });
  }

  return { showGoogle, comGoogle, delivery, setDelivery, googleNotice, googleBusy, readFromGoogle, prepareSubmit, confirmSend };
}
