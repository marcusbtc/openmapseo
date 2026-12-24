import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale } from "next-intl/server";

import { readingView } from "@/features/grid/grid-view";
import { gridLinks } from "@/features/grid/share/share-links";
import { fillText } from "@/features/grid/share/share-model";
import { GridSharePage } from "@/features/grid/share/share-page";
import { gridByToken } from "@/features/grid/share/share-store";
import { shareTexts } from "@/features/grid/share/share-texts";
import { clientBrand } from "@/features/reports/brand/brand";

import "@/features/reports/shared-report/shared-report.css";
import "@/features/grid/grid.css";
import "@/features/grid/share/share.css";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ token: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const shared = await gridByToken((await params).token);
  if (!shared) return { title: { absolute: "404" }, robots: { index: false, follow: false } };
  const [brand, texts] = await Promise.all([clientBrand(shared.accountId), shareTexts(await getLocale())]);
  const title = `${texts.title}: ${shared.business} · ${brand.name}`;
  const description = fillText(texts.reading, { keyword: shared.reading.palavra, n: shared.reading.tamanho });
  return { title: { absolute: title }, description, openGraph: { title, description, siteName: brand.name }, robots: { index: false, follow: false }, referrer: "no-referrer" };
}

export default async function GridSharedPage({ params }: Props) {
  const { token } = await params;
  const shared = await gridByToken(token);
  if (!shared) notFound();
  const locale = await getLocale();
  const [brand, texts] = await Promise.all([clientBrand(shared.accountId), shareTexts(locale)]);
  const vista = readingView({ nome: shared.business, leitura: shared.reading });
  return <GridSharePage vista={vista} brand={brand} texts={texts} lang={locale} pdfHref={gridLinks("", token).pdf} />;
}
