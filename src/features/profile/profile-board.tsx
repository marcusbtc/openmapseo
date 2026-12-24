"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { DescriptionWriter } from "@/features/description-writer/writer";
import type { IdItem } from "@/features/health/health";
import { MapStage } from "@/features/home/map-stage";
import type { StageView } from "@/features/home/street-map";
import { ContactFields } from "@/features/profile-edit/contact-fields";
import { EditWindow } from "@/features/profile-edit/edit-window";
import { useLocationEdit } from "@/features/profile-edit/use-location-edit";
import { useProfileEdit } from "@/features/profile-edit/use-profile-edit";
import { DESCRIPTION_MAX, type EditPart, type GoogleListing } from "@/platform/google-business/listing";
import type { ProfilePhoto } from "@/platform/google-business/media";
import Link from "@/ui/app/link";

import type { Board, GoogleLink, NextStep } from "./board";
import { BoardCard, Chips, GooglePhotosLink, Hours, Nothing, Photos } from "./board-cards";
import { PlaceCard } from "./place-card";
import { useListingEdit } from "./use-listing-edit";

const CONNECT = "/api/app/connect/google-empresa";
const CONNECTIONS = "/app/connections";
const GOOGLE = "https://business.google.com/";
const GRID_ITEMS = ["horario", "fotos", "descricao", "servicos", "atributos"] as const satisfies readonly IdItem[];

export type ProfileBoardProps = {
  business: { id: string; name: string };
  board: Board;
  photos: ProfilePhoto[];
  stage: StageView;
  link: GoogleLink | null;
  next: NextStep | null;
  listing: GoogleListing | null;
  fieldsRead: boolean;
  canEdit: boolean;
  writerPrice: number | null;
};

type Opener = (() => void) | { href: string } | null;

function NextStepBox({ step, open, busy }: { step: NextStep; open: (item: IdItem) => Opener; busy: boolean }) {
  const t = useTranslations("app.profile");
  const oauth = "oauth" in step && step.oauth;
  const text = step.kind === "fix" ? t(`next.fix.${FIX_TEXT[step.item]}`) : t(`next.${step.kind}`);
  const target: Opener = step.kind === "fix" ? open(step.item) : step.kind === "read" ? { href: "/app/health" } : step.kind === "done" ? null : { href: oauth ? CONNECT : CONNECTIONS };
  const action = step.kind === "fix" ? t(FIX_ACTION[step.item]) : step.kind === "done" ? null : t(`nextAction.${step.kind}`);
  return (
    <div className="bp-next">
      <p>{text}</p>
      {typeof target === "function" ? (
        <button type="button" className="oml-btn" onClick={busy ? undefined : target} aria-disabled={busy} aria-busy={busy}>
          {busy ? t("reading") : action}
        </button>
      ) : target ? (
        target.href.startsWith("/app") ? (
          <Link className="oml-btn" href={target.href}>
            {action}
          </Link>
        ) : (
          <a className="oml-btn" href={target.href} {...(target.href.startsWith("http") ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
            {action}
          </a>
        )
      ) : null}
    </div>
  );
}

const FIX_TEXT = {
  reivindicado: "claimed",
  categoria: "category",
  descricao: "description",
  telefone: "phone",
  site: "website",
  horario: "hours",
  endereco: "address",
  capa: "cover",
  fotos: "photos",
  servicos: "services",
  atributos: "attributes",
} as const satisfies Record<IdItem, string>;

const FIX_ACTION = {
  reivindicado: "openGoogle",
  categoria: "nextAction.category",
  descricao: "nextAction.description",
  telefone: "nextAction.phone",
  site: "nextAction.website",
  horario: "nextAction.hours",
  endereco: "nextAction.address",
  capa: "openGoogle",
  fotos: "openGoogle",
  servicos: "nextAction.services",
  atributos: "nextAction.attributes",
} as const satisfies Record<IdItem, string>;

export function ProfileBoard({ business, board, photos, stage, link, next, listing, fieldsRead, canEdit, writerPrice }: ProfileBoardProps) {
  const t = useTranslations("app.profile");
  const te = useTranslations("app.fichaGoogle");
  const tf = useTranslations("app.profileEdit");
  const contact = useProfileEdit(business.id);
  const location = useLocationEdit(business.id, business.name);
  const parts = useListingEdit(listing, business.id);
  const [writer, setWriter] = useState<{ open: boolean; saved: string | null }>({ open: false, saved: null });
  const [asked, setAsked] = useState<IdItem | null>(null);

  const live = link?.kind === "on" && canEdit;
  const fields = live && fieldsRead;
  const pending = contact.pending || location.pending;
  const ask = (item: IdItem, run: () => void) => () => {
    setAsked(item);
    setWriter((now) => ({ ...now, saved: null }));
    run();
  };
  const openContact = (item: IdItem) => ask(item, () => contact.open());
  const openPart = (part: EditPart) => () => {
    setWriter((now) => ({ ...now, saved: null }));
    parts.open(part);
  };
  const canServices = live && listing?.canServices === true;

  const opener = (item: IdItem): Opener => {
    if (item === "telefone" || item === "site") return fields ? openContact(item) : null;
    if (item === "endereco") return fields ? ask(item, location.openAddress) : null;
    if (item === "atributos") return fields ? ask(item, location.openAttributes) : null;
    if (item === "descricao") return live ? openPart("descricao") : null;
    if (item === "horario") return live ? openPart("horario") : null;
    if (item === "servicos") return canServices ? openPart("servicos") : null;
    if (item === "categoria") return { href: "#categories" };
    return { href: GOOGLE };
  };

  const editButton = (item: "descricao" | "horario" | "servicos" | "atributos", label: string) => {
    const open = opener(item);
    if (typeof open !== "function") return null;
    const opening = pending && asked === item;
    return (
      <button type="button" className="oml-btn2 oml-sm" onClick={pending ? undefined : open} aria-disabled={pending} aria-busy={opening} aria-label={opening ? undefined : t("editField", { field: label })}>
        {opening ? t("reading") : te("edit")}
      </button>
    );
  };

  const contactNotice = contact.phase.kind === "idle" && contact.phase.notice ? { text: contact.phase.notice, tone: contact.phase.tone } : null;
  const notice = contactNotice ?? location.notice ?? (parts.notice ? { text: parts.notice, tone: "ok" as const } : null) ?? (writer.saved ? { text: writer.saved, tone: "ok" as const } : null);
  const length = board.description ? [...board.description].length : 0;
  const cover = photos.find((photo) => photo.category === "COVER") ?? null;
  const nothingRead = link !== null && GRID_ITEMS.every((item) => board.states[item] === "desconhecido");
  const photosAreNext = next?.kind === "fix" && next.item === "fotos";
  const others = photos.filter((photo) => photo !== cover);

  return (
    <div className="bp" data-profile="board" data-link={link?.kind ?? "reading"} aria-busy={link === null}>
      <section className="db-hero bp-hero" aria-label={board.name}>
        <MapStage stage={stage} pins={[]} label={t("mapLabel", { name: board.name })} />
        <PlaceCard board={board} cover={cover?.url ?? null} edits={fields ? { contact: openContact("telefone"), address: ask("endereco", location.openAddress), pending } : null}>
          {link === null ? <p className="oml-s bp-reading">{t("reading")}</p> : next ? <NextStepBox step={next} open={opener} busy={pending} /> : null}
        </PlaceCard>
      </section>

      {link?.kind === "error" ? (
        <p className="oml-notice" data-tone="warn" role="status">
          {te.has(`errors.${link.code}`) ? te(`errors.${link.code}`) : te("errors.indisponivel")} {t("showingStored")}
        </p>
      ) : null}
      {notice ? (
        <p className="oml-notice" data-tone={notice.tone} role="status">
          {notice.text}
        </p>
      ) : null}

      {link?.kind === "on" && !canEdit ? <p className="oml-s">{te("ownerOnly")}</p> : null}

      {nothingRead ? null : (
        <div className="bp-grid">
          <div className="bp-column">
            <BoardCard id="horario" title={t("hoursTitle")} state={board.states.horario} actions={editButton("horario", t("hoursTitle"))}>
              <Hours board={board} />
            </BoardCard>
            <BoardCard id="fotos" title={t("photosTitle")} state={board.states.fotos} actions={link?.kind === "on" && !photosAreNext ? <GooglePhotosLink /> : null}>
              <Photos board={board} photos={others} />
            </BoardCard>
          </div>
          <div className="bp-column">
            <BoardCard
              id="descricao"
              title={t("descriptionTitle")}
              state={board.states.descricao}
              actions={
                live ? (
                  <>
                    {fields && writerPrice !== null ? (
                      <button type="button" className="oml-btn3 oml-sm" onClick={() => setWriter({ open: true, saved: null })}>
                        {t("writeWithAi")}
                      </button>
                    ) : null}
                    {editButton("descricao", t("descriptionTitle"))}
                  </>
                ) : null
              }
            >
              {board.description ? (
                <>
                  <p className="oml-p profile-desc">{board.description}</p>
                  <p className="oml-s">{t("descriptionCount", { n: length, max: DESCRIPTION_MAX })}</p>
                </>
              ) : (
                <Nothing state={board.states.descricao} />
              )}
            </BoardCard>
            <BoardCard id="servicos" title={t("servicesTitle")} state={board.states.servicos} actions={editButton("servicos", t("servicesTitle"))}>
              <Chips values={board.services} state={board.states.servicos} />
              {live && listing && !listing.canServices ? <p className="oml-s">{te("servicesLocked")}</p> : null}
            </BoardCard>
            <BoardCard id="atributos" title={t("attributesTitle")} state={board.states.atributos} actions={editButton("atributos", t("attributesTitle"))}>
              <Chips values={board.attributes} state={board.states.atributos} checked />
            </BoardCard>
          </div>
        </div>
      )}

      <EditWindow edit={contact} title={tf("formTitle")} businessName={business.name}>
        {(props) => <ContactFields {...props} />}
      </EditWindow>
      {location.dialog}
      {parts.dialog}
      {writerPrice !== null && fields ? (
        <DescriptionWriter
          profileId={business.id}
          businessName={business.name}
          price={writerPrice}
          open={writer.open}
          close={() => setWriter({ open: false, saved: null })}
          saved={(saved) => setWriter({ open: false, saved })}
        />
      ) : null}
    </div>
  );
}
