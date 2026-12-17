import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/ui/app/page-header";

export default async function AppNotFound() {
  const [t, nav] = await Promise.all([getTranslations("acesso"), getTranslations("app.nav")]);
  return (
    <div className="oml-page">
      <PageHeader title={t("missing")} lede={t("missingBody")} />
      <div className="oml-row">
        <Link className="oml-btn" href="/app">
          {nav("home")}
        </Link>
      </div>
    </div>
  );
}
