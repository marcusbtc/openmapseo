import "server-only";

import { getLocale } from "next-intl/server";

import type { ScopedBusiness } from "@/features/businesses/scoped-business";
import { aiWritingOn, AI_DRAFT_ITEM } from "@/features/posts/writing/ai-drafts";
import { quote } from "@/features/gbp/prices";
import { attributeName, preAnalysisCopy } from "@/features/pre-analysis/copy";
import { readEditableFields } from "@/features/profile-edit/service";
import { db } from "@/platform/db/db";
import type { StageView } from "@/features/home/street-map";
import { stageOf } from "@/features/home/street-map";
import { listingState, type ListingState } from "@/platform/google-business/google-listing";
import { profilePhotos } from "@/platform/google-business/posts";

import type { LiveGoogle } from "./board";
import type { GoogleLink } from "./panel";

const STREET_SPACING = 500;
const MAP_SIZE = 2;

export async function businessStage(accountId: string, profileId: string): Promise<StageView> {
  const place = await db.googleProfile.findFirst({ where: { id: profileId, accountId }, select: { latitude: true, longitude: true } });
  const center = place && place.latitude !== null && place.longitude !== null ? { latitude: place.latitude, longitude: place.longitude } : null;
  return stageOf({ center, business: center, spacing: STREET_SPACING, size: MAP_SIZE });
}

function linkOf(state: ListingState): GoogleLink {
  if (state.tipo === "conectado") return { kind: "on" };
  if (state.tipo === "sem_vinculo") return { kind: "link" };
  if (state.tipo === "erro") return { kind: "error", code: state.codigo };
  return { kind: state.tipo === "caiu" ? "renew" : "connect", oauth: state.oauth };
}

export async function readLive(accountId: string, business: ScopedBusiness): Promise<{ link: GoogleLink; live: LiveGoogle }> {
  if (!business.googleLocation) return { link: linkOf(await listingState(accountId, business, await getLocale())), live: { listing: null, fields: null, photos: null } };
  const [state, fields, photos] = await Promise.all([listingState(accountId, business, await getLocale()), readEditableFields(accountId, business.id), profilePhotos(accountId, business.googleLocation)]);
  return {
    link: linkOf(state),
    live: {
      listing: state.tipo === "conectado" ? state.ficha : null,
      fields: fields.ok ? { values: fields.values, serviceArea: fields.serviceArea } : null,
      photos: photos.ok ? photos.photos : null,
    },
  };
}

export async function descriptionPrice(): Promise<number | null> {
  return (await aiWritingOn()) ? quote(AI_DRAFT_ITEM) : null;
}

const MACHINE_NAME = /^[a-z0-9_]+$/;

export async function attributeLabels(): Promise<(attributes: string[]) => string[]> {
  const copy = preAnalysisCopy(await getLocale());
  return (attributes) => attributes.map((name) => (MACHINE_NAME.test(name) ? attributeName(name, copy) : name));
}
