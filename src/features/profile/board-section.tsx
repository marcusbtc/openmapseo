import "server-only";

import type { ScopedBusiness } from "@/features/businesses/scoped-business";
import type { Card } from "@/features/gbp/card";
import type { PublicProfile } from "@/features/health/health";
import type { StageView } from "@/features/home/street-map";

import { buildBoard, nextStep, type LiveGoogle } from "./board";
import { attributeLabels, descriptionPrice, readLive } from "./board-data";
import { ProfileBoard } from "./profile-board";

const NOTHING_LIVE: LiveGoogle = { listing: null, fields: null, photos: null };

type BoardSource = { business: ScopedBusiness; card: Card; reading: PublicProfile | null; stage: StageView; canEdit: boolean };

export async function StoredBoard({ business, card, reading, stage }: BoardSource) {
  const board = buildBoard({ card, reading, live: NOTHING_LIVE, labelsOf: await attributeLabels() });
  return <ProfileBoard business={{ id: business.id, name: business.name }} board={board} photos={[]} stage={stage} link={null} next={null} listing={null} fieldsRead={false} canEdit={false} writerPrice={null} />;
}

export async function LiveBoard({ accountId, business, card, reading, stage, canEdit }: BoardSource & { accountId: string }) {
  const [{ link, live }, writerPrice, labelsOf] = await Promise.all([readLive(accountId, business), descriptionPrice(), attributeLabels()]);
  const board = buildBoard({ card, reading, live, labelsOf });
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
