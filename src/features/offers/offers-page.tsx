import { getTranslations } from "next-intl/server";

import { context } from "@/platform/app-context";
import { readOffers } from "@/features/offers/store";
import type { OfferKind } from "@/features/offers/model";
import { businessForPage } from "@/features/businesses/scoped-business";
import { listingConnection } from "@/platform/google-business/google-listing";

import type { GoogleOffers } from "./use-google-services";

import { OffersScreen } from "./offers-screen";
import "./offers.css";

function print(text: string): string {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (Math.imul(31, h) + text.charCodeAt(i)) | 0;
  return `${text.length}-${(h >>> 0).toString(36)}`;
}

async function googleOffers(accountId: string): Promise<GoogleOffers> {
  const [connection, onScreen] = await Promise.all([listingConnection(accountId), businessForPage(undefined)]);
  const business = onScreen.state === "found" ? onScreen.business : null;
  const negocio = business ? { id: business.id, nome: business.name } : null;
  if (connection.tipo === "conectado" && !business?.googleLocation) return { tipo: "sem_vinculo", negocio };
  return { tipo: connection.tipo, negocio };
}

export async function OffersPage({ tipo }: { tipo: OfferKind }) {
  const c = await context();
  if (!c) return null;
  const businessName = c.businessName || (await getTranslations("app.ofertas"))("yourBusiness");
  if (!c.accountId) return <OffersScreen tipo={tipo} items={[]} businessName={businessName} exemplo />;
  const [reading, google] = await Promise.all([readOffers(c.accountId), tipo === "services" ? googleOffers(c.accountId) : null]);
  const items = reading.ok ? reading.offers[tipo] : [];
  const key = print(JSON.stringify(items));
  return <OffersScreen key={key} tipo={tipo} items={items} businessName={businessName} exemplo={false} ilegivel={!reading.ok} google={google} />;
}
