import { getTranslations } from "next-intl/server";

import { context } from "@/platform/app-context";
import { readOffers } from "@/features/offers/store";
import type { OfferKind } from "@/features/offers/model";
import type { PageQuery } from "@/ui/app/business-address";
import { businessScreen } from "@/features/businesses/business-screen";
import type { ScopedBusiness } from "@/features/businesses/scoped-business";
import { listingConnection } from "@/features/profile/google-listing";

import { ProductsScreen } from "./products/products-screen";
import { serviceFacts } from "./services/facts";
import { ServicesScreen } from "./services/services-screen";
import type { GoogleOffers } from "./use-google-services";
import "./products/products.css";
import "./services/services.css";

const ROUTE = { products: "/app/products", services: "/app/services" } as const;

async function googleOffers(accountId: string, business: ScopedBusiness | null): Promise<GoogleOffers> {
  const connection = await listingConnection(accountId);
  const linked = business ? { id: business.id, name: business.name } : null;
  if (connection.type === "conectado" && !business?.googleLocation) return { type: "sem_vinculo", business: linked };
  return { type: connection.type, business: linked };
}

async function ProductsPage({ accountId, business, businessName }: { accountId: string | null; business: ScopedBusiness | null; businessName: string }) {
  const reading = accountId ? await readOffers(accountId, business?.id ?? null) : null;
  return <ProductsScreen key={business?.id} products={reading?.ok ? reading.offers.products : []} businessId={business?.id ?? null} businessName={businessName} sample={!accountId} unreadable={reading?.ok === false} />;
}

async function ServicesPage({ accountId, business, businessName }: { accountId: string; business: ScopedBusiness | null; businessName: string }) {
  const [reading, google] = await Promise.all([readOffers(accountId, business?.id ?? null), googleOffers(accountId, business)]);
  const items = reading.ok ? reading.offers.services : [];
  const facts = business && reading.ok ? await serviceFacts(accountId, business.id, items) : null;
  return <ServicesScreen key={business?.id} items={items} businessId={business?.id ?? null} businessName={businessName} sample={false} unreadable={!reading.ok} google={google} facts={facts} />;
}

export async function OffersPage({ type, query }: { type: OfferKind; query: PageQuery }) {
  const screen = await businessScreen(ROUTE[type], query);
  if (screen.notice) return screen.notice;
  const c = await context();
  if (!c) return null;
  const { business } = screen;
  const businessName = business?.name ?? (await getTranslations("app.ofertas"))("yourBusiness");
  if (type === "products") return <ProductsPage accountId={c.accountId} business={business} businessName={businessName} />;
  if (!c.accountId) return <ServicesScreen items={[]} businessId={null} businessName={businessName} sample />;
  return <ServicesPage accountId={c.accountId} business={business} businessName={businessName} />;
}
