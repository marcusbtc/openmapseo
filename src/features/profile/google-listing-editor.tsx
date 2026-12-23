"use client";

import { useTranslations } from "next-intl";
import Link from "@/ui/app/link";
import { useRouter } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";

import { prepareGoogleListing, saveGoogleListing, type PreviewBusiness } from "@/features/profile/google-listing-actions";
import type { Edit, EditPart, GoogleListing } from "@/platform/google-business/listing";

import { daysOf, inputOf, type Fields } from "./google-listing-fields";
import { GoogleListingForm } from "./google-listing-form";
import { HoursTable } from "./google-listing-hours";
import { GoogleListingPreview } from "./google-listing-preview";
import { ServiceNames } from "./google-listing-services";
import { Window } from "./google-listing-window";

type Phase =
  | { tipo: "parado"; aviso?: string }
  | { tipo: "editando"; campos: Fields; erro?: string }
  | { tipo: "previa"; campos: Fields; edit: Edit; assinatura: string; negocio: PreviewBusiness; erro?: string };

export function GoogleListingEditor({ ficha, business, podeEditar }: { ficha: GoogleListing; business: { id: string; name: string }; podeEditar: boolean }) {
  const t = useTranslations("app.fichaGoogle");
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>({ tipo: "parado" });
  const [pending, begin] = useTransition();
  const errorOf = (code: string) => (t.has(`errors.${code}`) ? t(`errors.${code}`) : t("errors.indisponivel"));

  const open = (part: EditPart) => {
    const fields: Fields =
      part === "descricao" ? { parte: part, descricao: ficha.descricao } : part === "horario" ? { parte: part, dias: daysOf(ficha.horario) } : { parte: part, servicos: ficha.servicos.map((s) => ({ ...s })) };
    setPhase({ tipo: "editando", campos: fields });
  };

  const viewPreview = (fields: Fields) =>
    begin(async () => {
      const r = await prepareGoogleListing(business.id, inputOf(fields)).catch(() => ({ ok: false as const, erro: "indisponivel" as const }));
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
  if (phase.tipo === "previa") {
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

  const button = (part: EditPart) =>
    podeEditar ? (
      <button type="button" className="oml-btn2 oml-sm" onClick={() => open(part)} data-listing-edit={part}>
        {t("edit")}
      </button>
    ) : null;

  return (
    <div className="oml-col fg" data-listing-google="connected">
      {window ? <Window close={close}>{window}</Window> : null}
      <p className="oml-s">{t("profile", { local: business.name })}</p>
      {!podeEditar ? <p className="oml-s">{t("ownerOnly")}</p> : null}
      {phase.tipo === "parado" && phase.aviso ? (
        <p className="oml-p oml-ok" role="status">
          {phase.aviso}
        </p>
      ) : null}

      <div className="oml-col fg-part" data-listing-part="description">
        <div className="oml-row oml-sp">
          <h3 className="oml-h3">{t("description")}</h3>
          {button("descricao")}
        </div>
        {ficha.descricao ? <p className="oml-p profile-desc">{ficha.descricao}</p> : <p className="oml-s">{t("empty")}</p>}
      </div>

      <div className="oml-col fg-part" data-listing-part="hours">
        <div className="oml-row oml-sp">
          <h3 className="oml-h3">{t("hours")}</h3>
          {button("horario")}
        </div>
        <HoursTable hours={ficha.horario} />
      </div>

      <div className="oml-col fg-part" data-listing-part="services">
        <div className="oml-row oml-sp">
          <h3 className="oml-h3">{t("services")}</h3>
          {ficha.canServices ? button("servicos") : null}
        </div>
        <ServiceNames services={ficha.servicos} />
        <p className="oml-s">
          {ficha.canServices ? t("servicesNote", { n: ficha.estruturados }) : t("servicesLocked")} <Link href="/app/services">{t("servicesList")}</Link>
        </p>
        <p className="oml-s">{t("productsNote")}</p>
      </div>
    </div>
  );
}
