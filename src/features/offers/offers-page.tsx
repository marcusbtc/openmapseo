import { getTranslations } from "next-intl/server";

import { context } from "@/platform/app-context";
import { readOffers } from "@/features/offers/store";
import type { OfferKind } from "@/features/offers/model";
import type { PageQuery } from "@/features/businesses/address";
import { businessScreen } from "@/features/businesses/business-screen";
import type { ScopedBusiness } from "@/features/businesses/scoped-business";
import { listingConnection } from "@/platform/google-business/google-listing";

import { ProductsScreen } from "./products/products-screen";
import type { GoogleOffers } from "./use-google-services";

import { OffersScreen } from "./offers-screen";
import "./offers.css";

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

async function Products({ accountId, business }: { accountId: string | null; business: ScopedBusiness | null }) {
  const businessName = business?.name ?? (await getTranslations("app.ofertas"))("yourBusiness");
  const reading = accountId ? await readOffers(accountId, business?.id ?? null) : null;
  return <ProductsScreen key={business?.id} products={reading?.ok ? reading.offers.products : []} businessId={business?.id ?? null} businessName={businessName} sample={!accountId} unreadable={reading?.ok === false} />;
}

export async function OffersPage({ tipo, query }: { tipo: OfferKind; query: PageQuery }) {
  const screen = await businessScreen(ROUTE[tipo], query);
  if (screen.notice) return screen.notice;
  const c = await context();
  if (!c) return null;
  const { business } = screen;
  if (tipo === "products") return <Products accountId={c.accountId} business={business} />;
  const businessName = business?.name ?? (await getTranslations("app.ofertas"))("yourBusiness");
  if (!c.accountId) return <OffersScreen tipo={tipo} items={[]} businessId={null} businessName={businessName} exemplo />;
  const [reading, google] = await Promise.all([readOffers(c.accountId, business?.id ?? null), tipo === "services" ? googleOffers(c.accountId, business) : null]);
  const items = reading.ok ? reading.offers[tipo] : [];
  const key = `${business?.id}-${print(JSON.stringify(items))}`;
  return <OffersScreen key={key} tipo={tipo} items={items} businessId={business?.id ?? null} businessName={businessName} exemplo={false} ilegivel={!reading.ok} google={google} />;
}
