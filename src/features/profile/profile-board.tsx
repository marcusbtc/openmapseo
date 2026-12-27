"use client";

import { useTranslations } from "next-intl";

import { MapStage } from "@/features/home/map-stage";
import type { StageView } from "@/features/home/street-map";
import type { ProfilePhoto } from "@/platform/google-business/media";

import type { Board } from "./board";
import { isUnread } from "./board-reading";
import { BoardCard, Chips, Description, GooglePhotosLink, Hours, Photos } from "./board-cards";
import { NextStepBox } from "./next-step";
import type { Panel } from "./panel";
import { PlaceCard } from "./place-card";
import { useBoardEdits, type BoardEdits } from "./use-board-edits";

const GRID_ITEMS = ["horario", "fotos", "descricao", "servicos", "atributos"] as const;

function BoardGrid({ fields, photos, panel, edits }: { fields: Board["fields"]; photos: ProfilePhoto[]; panel: Panel; edits: BoardEdits }) {
  const t = useTranslations("app.profile");
  const te = useTranslations("app.fichaGoogle");
  const photosAreNext = panel.next?.kind === "fix" && panel.next.item === "fotos";
  const write = edits.write ? (
    <button type="button" className="oml-btn3 oml-sm" onClick={edits.write}>
      {t("writeWithAi")}
    </button>
  ) : null;
  return (
    <div className="bp-grid">
      <div className="bp-column">
        <BoardCard id="horario" state={fields.horario.state} edits={edits}>
          <Hours hours={fields.horario} />
        </BoardCard>
        <BoardCard id="fotos" state={fields.fotos.state} edits={edits} action={panel.link === "on" && !photosAreNext ? <GooglePhotosLink /> : null}>
          <Photos fields={fields} photos={photos} />
        </BoardCard>
      </div>
      <div className="bp-column">
        <BoardCard id="descricao" state={fields.descricao.state} edits={edits} action={write}>
          <Description description={fields.descricao} />
        </BoardCard>
        <BoardCard id="servicos" state={fields.servicos.state} edits={edits}>
          <Chips names={fields.servicos} />
          {panel.edits && !edits.can("servicos") ? <p className="oml-s">{te("servicesLocked")}</p> : null}
        </BoardCard>
        <BoardCard id="atributos" state={fields.atributos.state} edits={edits}>
          <Chips names={fields.atributos} checked />
        </BoardCard>
      </div>
    </div>
  );
}

export function ProfileBoard({ business, board, photos, stage, panel }: { business: { id: string; name: string }; board: Board; photos: ProfilePhoto[]; stage: StageView; panel: Panel }) {
  const t = useTranslations("app.profile");
  const te = useTranslations("app.fichaGoogle");
  const edits = useBoardEdits(business, panel.edits);
  const reading = panel.link === "reading";
  const nothingRead = !reading && GRID_ITEMS.every((item) => isUnread(board.fields[item]));
  const cover = photos.find((photo) => photo.category === "COVER");
  const contact = edits.can("telefone") ? { contact: () => edits.open("telefone"), address: () => edits.open("endereco"), pending: edits.busy !== null } : null;

  return (
    <div className="bp" data-profile="board" data-link={panel.link} aria-busy={reading}>
      <section className="db-hero bp-hero" aria-label={board.name}>
        <MapStage stage={stage} pins={[]} label={t("mapLabel", { name: board.name })} />
        <PlaceCard board={board} cover={cover?.url ?? null} edits={contact}>
          {reading ? <p className="oml-s bp-reading">{t("reading")}</p> : null}
          {panel.next ? <NextStepBox step={panel.next} edits={edits} /> : null}
        </PlaceCard>
      </section>

      {panel.link === "error" ? (
        <p className="oml-notice" data-tone="warn" role="status">
          {te(te.has(`errors.${panel.code}`) ? `errors.${panel.code}` : "errors.indisponivel")} {t("showingStored")}
        </p>
      ) : null}
      {edits.notice ? (
        <p className="oml-notice" data-tone={edits.notice.tone} role="status">
          {edits.notice.text}
        </p>
      ) : null}
      {panel.link === "on" && !panel.edits ? <p className="oml-s">{te("ownerOnly")}</p> : null}

      {nothingRead ? null : <BoardGrid fields={board.fields} photos={photos.filter((photo) => photo !== cover)} panel={panel} edits={edits} />}
      {edits.windows}
    </div>
  );
}
