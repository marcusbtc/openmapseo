import { getTranslations } from "next-intl/server";

import { context } from "@/platform/app-context";
import { readOffers } from "@/features/offers/store";
import type { OfferKind } from "@/features/offers/model";
import type { PageQuery } from "@/features/businesses/address";
import { businessScreen } from "@/features/businesses/business-screen";
import type { ScopedBusiness } from "@/features/businesses/scoped-business";
import { listingConnection } from "@/platform/google-business/google-listing";

import type { GoogleOffers } from "./use-google-services";

import { OffersScreen } from "./offers-screen";
import { serviceFacts } from "./services/facts";
import { ServicesScreen } from "./services/services-screen";
import "./offers.css";
import "./services/services.css";

function print(text: string): string {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (Math.imul(31, h) + text.charCodeAt(i)) | 0;
  return `${text.length}-${(h >>> 0).toString(36)}`;
}

const ROUTE = { products: "/app/products", services: "/app/services" } as const;

async function googleOffers(accountId: string, business: ScopedBusiness | null): Promise<GoogleOffers> {
  const connection = await listingConnection(accountId);
  const negocio = business ? { id: business.id, nome: business.name } : null;
  if (connection.tipo === "conectado" && !business?.googleLocation) return { tipo: "sem_vinculo", negocio };
  return { tipo: connection.tipo, negocio };
}

async function ServicesPage({ accountId, business, businessName }: { accountId: string; business: ScopedBusiness | null; businessName: string }) {
  const [reading, google] = await Promise.all([readOffers(accountId, business?.id ?? null), googleOffers(accountId, business)]);
  const items = reading.ok ? reading.offers.services : [];
  const facts = business && reading.ok ? await serviceFacts(accountId, business.id, items) : null;
  return <ServicesScreen key={business?.id} items={items} businessId={business?.id ?? null} businessName={businessName} sample={false} unreadable={!reading.ok} google={google} facts={facts} />;
}

export async function OffersPage({ tipo, query }: { tipo: OfferKind; query: PageQuery }) {
  const screen = await businessScreen(ROUTE[tipo], query);
  if (screen.notice) return screen.notice;
  const c = await context();
  if (!c) return null;
  const { business } = screen;
  const businessName = business?.name ?? (await getTranslations("app.ofertas"))("yourBusiness");
  if (!c.accountId && tipo === "services") return <ServicesScreen items={[]} businessId={null} businessName={businessName} sample />;
  if (!c.accountId) return <OffersScreen tipo={tipo} items={[]} businessId={null} businessName={businessName} exemplo />;
  if (tipo === "services") return <ServicesPage accountId={c.accountId} business={business} businessName={businessName} />;
  const reading = await readOffers(c.accountId, business?.id ?? null);
  const items = reading.ok ? reading.offers[tipo] : [];
  const key = `${business?.id}-${print(JSON.stringify(items))}`;
  return <OffersScreen key={key} tipo={tipo} items={items} businessId={business?.id ?? null} businessName={businessName} exemplo={false} ilegivel={!reading.ok} />;
}
