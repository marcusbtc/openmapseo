import { getTranslations } from "next-intl/server";

export async function AccessNotice() {
  const t = await getTranslations("app.semAcesso");
  return (
    <main className="cx-no-access">
      <p className="cx-eyebrow">Open Map SEO</p>
      <h1 className="cx-title">{t("title")}</h1>
      <p className="cx-subtitle">{t("body")}</p>
    </main>
  );
}
