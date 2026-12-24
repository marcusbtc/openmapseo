import "server-only";

import { getLocale } from "next-intl/server";

import { clientBrand } from "@/features/reports/brand/brand";

import { readingView } from "../grid-view";
import { shareView } from "./share-model";
import { shareDate } from "./share-page";
import { gridPdf, pdfFileName } from "./share-pdf";
import type { SharedGrid } from "./share-store";
import { shareTexts } from "./share-texts";

export const PRIVATE_HEADERS = { "cache-control": "private, no-store", "x-robots-tag": "noindex, nofollow" };

export async function gridPdfResponse(shared: SharedGrid): Promise<Response> {
  const locale = await getLocale();
  const [brand, texts] = await Promise.all([clientBrand(shared.accountId), shareTexts(locale)]);
  const view = shareView(readingView({ nome: shared.business, leitura: shared.reading }));
  const pdf = gridPdf(view, brand, texts, locale, shareDate(view.readAt, locale));
  return new Response(pdf as BodyInit, {
    headers: { ...PRIVATE_HEADERS, "content-type": "application/pdf", "content-disposition": `inline; filename="${pdfFileName(view.business, view.keyword)}"` },
  });
}
