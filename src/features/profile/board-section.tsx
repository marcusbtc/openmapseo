import "server-only";

import { getLocale } from "next-intl/server";

import type { ScopedBusiness } from "@/features/businesses/scoped-business";
import type { Card } from "@/features/gbp/card";
import type { PublicProfile } from "@/features/health/health";
import type { StageView } from "@/features/home/street-map";

import { buildBoard, nextStep, type Board, type LiveGoogle } from "./board";
import { attributeLabels, descriptionPrice, readLive } from "./board-data";
import { ProfileBoard } from "./profile-board";

const NOTHING_LIVE: LiveGoogle = { listing: null, fields: null, photos: null };

type BoardSource = { business: ScopedBusiness; card: Card; reading: PublicProfile | null; stage: StageView; canEdit: boolean };

function withLabels(board: Board, locale: string): Board {
  return { ...board, attributes: board.attributes && attributeLabels(board.attributes, locale) };
}

export async function StoredBoard({ business, card, reading, stage }: BoardSource) {
  const board = withLabels(buildBoard({ card, reading, live: NOTHING_LIVE }), await getLocale());
  return <ProfileBoard business={{ id: business.id, name: business.name }} board={board} photos={[]} stage={stage} link={null} next={null} listing={null} fieldsRead={false} canEdit={false} writerPrice={null} />;
}

export async function LiveBoard({ accountId, business, card, reading, stage, canEdit }: BoardSource & { accountId: string }) {
  const [{ link, live }, writerPrice, locale] = await Promise.all([readLive(accountId, business), descriptionPrice(), getLocale()]);
  const board = withLabels(buildBoard({ card, reading, live }), locale);
  return (
    <ProfileBoard
      business={{ id: business.id, name: board.name }}
      board={board}
      photos={live.photos ?? []}
      stage={stage}
      link={link}
      next={nextStep(board, link, canEdit)}
      listing={live.listing}
      fieldsRead={live.fields !== null}
      canEdit={canEdit}
      writerPrice={writerPrice}
    />
  );
}
