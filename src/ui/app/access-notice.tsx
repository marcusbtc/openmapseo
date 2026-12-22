import { getTranslations } from "next-intl/server";

export async function AccessNotice() {
  const t = await getTranslations("app.semAcesso");
  return (
    <main className="oml-page cx-no-access">
      <div className="oml-empty" data-align="center">
        <p className="oml-k">Open Map SEO</p>
        <h1 className="oml-h1">{t("title")}</h1>
        <p className="oml-p">{t("body")}</p>
      </div>
    </main>
  );
}
