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
import type { ProfilePhoto } from "@/platform/google-business/media";

import { isUnread, type Board } from "./board";
import { BoardCard, Chips, Description, GooglePhotosLink, Hours, Photos } from "./board-cards";
import { NextStepBox } from "./next-step";
import type { EditableItem, Panel } from "./panel";
import { PlaceCard } from "./place-card";
import { useListingEdit } from "./use-listing-edit";

const GRID_ITEMS = ["horario", "fotos", "descricao", "servicos", "atributos"] as const;

export function ProfileBoard({ business, board, photos, stage, panel }: { business: { id: string; name: string }; board: Board; photos: ProfilePhoto[]; stage: StageView; panel: Panel }) {
  const t = useTranslations("app.profile");
  const te = useTranslations("app.fichaGoogle");
  const tf = useTranslations("app.profileEdit");
  const contact = useProfileEdit(business.id);
  const location = useLocationEdit(business.id, business.name);
  const listing = useListingEdit(panel.edits?.listing ?? null, business.id);
  const [writer, setWriter] = useState<{ open: boolean; saved: string | null }>({ open: false, saved: null });
  const [asked, setAsked] = useState<EditableItem | null>(null);

  const { fields } = board;
  const reading = panel.link === "reading";
  const writerPrice = panel.edits?.writerPrice ?? null;
  const pending = contact.pending || location.pending;
  const can = (item: IdItem): item is EditableItem => panel.edits?.items.some((own) => own === item) ?? false;
  const open = (item: EditableItem) => () => {
    setAsked(item);
    setWriter((now) => ({ ...now, saved: null }));
    if (item === "telefone" || item === "site") contact.open();
    else if (item === "endereco") location.openAddress();
    else if (item === "atributos") location.openAttributes();
    else listing.open(item);
  };

  const editButton = (item: "descricao" | "horario" | "servicos" | "atributos", label: string) => {
    if (!can(item)) return null;
    const opening = pending && asked === item;
    return (
      <button type="button" className="oml-btn2 oml-sm" onClick={pending ? undefined : open(item)} aria-disabled={pending} aria-busy={opening} aria-label={opening ? undefined : t("editField", { field: label })}>
        {opening ? t("reading") : te("edit")}
      </button>
    );
  };

  const contactNotice = contact.phase.kind === "idle" && contact.phase.notice ? { text: contact.phase.notice, tone: contact.phase.tone } : null;
  const notice = contactNotice ?? location.notice ?? (listing.notice ? { text: listing.notice, tone: "ok" as const } : null) ?? (writer.saved ? { text: writer.saved, tone: "ok" as const } : null);
  const cover = photos.find((photo) => photo.category === "COVER") ?? null;
  const nothingRead = !reading && GRID_ITEMS.every((item) => isUnread(fields[item]));
  const photosAreNext = panel.next?.kind === "fix" && panel.next.item === "fotos";
  const others = photos.filter((photo) => photo !== cover);

  return (
    <div className="bp" data-profile="board" data-link={panel.link} aria-busy={reading}>
      <section className="db-hero bp-hero" aria-label={board.name}>
        <MapStage stage={stage} pins={[]} label={t("mapLabel", { name: board.name })} />
        <PlaceCard board={board} cover={cover?.url ?? null} edits={can("telefone") ? { contact: open("telefone"), address: open("endereco"), pending } : null}>
          {reading ? <p className="oml-s bp-reading">{t("reading")}</p> : null}
          {panel.next ? <NextStepBox step={panel.next} open={panel.next.kind === "fix" && can(panel.next.item) ? open(panel.next.item) : null} busy={pending} /> : null}
        </PlaceCard>
      </section>

      {panel.link === "error" ? (
        <p className="oml-notice" data-tone="warn" role="status">
          {te(te.has(`errors.${panel.code}`) ? `errors.${panel.code}` : "errors.indisponivel")} {t("showingStored")}
        </p>
      ) : null}
      {notice ? (
        <p className="oml-notice" data-tone={notice.tone} role="status">
          {notice.text}
        </p>
      ) : null}

      {panel.link === "on" && !panel.edits ? <p className="oml-s">{te("ownerOnly")}</p> : null}

      {nothingRead ? null : (
        <div className="bp-grid">
          <div className="bp-column">
            <BoardCard id="horario" title={t("hoursTitle")} state={fields.horario.state} actions={editButton("horario", t("hoursTitle"))}>
              <Hours hours={fields.horario} />
            </BoardCard>
            <BoardCard id="fotos" title={t("photosTitle")} state={fields.fotos.state} actions={panel.link === "on" && !photosAreNext ? <GooglePhotosLink /> : null}>
              <Photos fields={fields} photos={others} />
            </BoardCard>
          </div>
          <div className="bp-column">
            <BoardCard
              id="descricao"
              title={t("descriptionTitle")}
              state={fields.descricao.state}
              actions={
                can("descricao") ? (
                  <>
                    {writerPrice !== null ? (
                      <button type="button" className="oml-btn3 oml-sm" onClick={() => setWriter({ open: true, saved: null })}>
                        {t("writeWithAi")}
                      </button>
                    ) : null}
                    {editButton("descricao", t("descriptionTitle"))}
                  </>
                ) : null
              }
            >
              <Description description={fields.descricao} />
            </BoardCard>
            <BoardCard id="servicos" title={t("servicesTitle")} state={fields.servicos.state} actions={editButton("servicos", t("servicesTitle"))}>
              <Chips names={fields.servicos} />
              {panel.edits && !can("servicos") ? <p className="oml-s">{te("servicesLocked")}</p> : null}
            </BoardCard>
            <BoardCard id="atributos" title={t("attributesTitle")} state={fields.atributos.state} actions={editButton("atributos", t("attributesTitle"))}>
              <Chips names={fields.atributos} checked />
            </BoardCard>
          </div>
        </div>
      )}

      <EditWindow edit={contact} title={tf("formTitle")} businessName={business.name}>
        {(props) => <ContactFields {...props} />}
      </EditWindow>
      {location.dialog}
      {listing.dialog}
      {writerPrice !== null ? (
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
