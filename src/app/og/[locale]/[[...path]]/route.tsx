import { ogImage } from "@/features/site/og-image";
import { ogTitleFor } from "@/features/site/og-title";
import { isLocale } from "@/platform/i18n/locale";

export async function GET(_request: Request, { params }: { params: Promise<{ locale: string; path?: string[] }> }) {
  const { locale, path = [] } = await params;
  const title = isLocale(locale) ? ogTitleFor(`/${path.join("/")}`, locale) : null;
  if (!title) return new Response(null, { status: 404 });
  return ogImage(title);
}
