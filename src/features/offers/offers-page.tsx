import { getTranslations } from "next-intl/server";

import { context } from "@/platform/app-context";
import { readOffers } from "@/features/offers/store";
import type { OfferKind } from "@/features/offers/model";
import { listingConnection } from "@/platform/google-business/google-listing";

import { OffersScreen } from "./offers-screen";
import "./offers.css";

function print(text: string): string {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (Math.imul(31, h) + text.charCodeAt(i)) | 0;
  return `${text.length}-${(h >>> 0).toString(36)}`;
}

export async function OffersPage({ tipo }: { tipo: OfferKind }) {
  const c = await context();
  if (!c) return null;
  const businessName = c.businessName || (await getTranslations("app.ofertas"))("yourBusiness");
  if (!c.accountId) return <OffersScreen tipo={tipo} items={[]} businessName={businessName} exemplo />;
  const [reading, connection] = await Promise.all([readOffers(c.accountId), tipo === "services" ? listingConnection(c.accountId) : null]);
  const items = reading.ok ? reading.offers[tipo] : [];
  const key = print(JSON.stringify(items));
  return <OffersScreen key={key} tipo={tipo} items={items} businessName={businessName} exemplo={false} ilegivel={!reading.ok} google={connection ? { tipo: connection.tipo } : null} />;
}
