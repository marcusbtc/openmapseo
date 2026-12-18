import Link from "@/features/site/local-link";
import { getTranslations } from "next-intl/server";

import { PinBrand } from "@/demo/components/brand";
import { sourceCodeUrl } from "@/features/site/legal";

export async function Rodape() {
  const t = await getTranslations("site");
  const source = sourceCodeUrl();
  return (
    <footer className="footer-site">
      <div className="footer-brand">
        <Link className="brand" href="/">
          <PinBrand id="rodape" tamanho={24} />
          Open Map SEO
        </Link>
        <p className="s">{t("chrome.tagline")}</p>
        <p className="s">{t("legal.links.attribution")}</p>
      </div>
      <div className="links-footer">
        <nav aria-label={t("columns.product")}>
          <p className="footer-label">{t("columns.product")}</p>
          <Link href="/">{t("links.home")}</Link>
          <Link href="/features">{t("links.features")}</Link>
          <Link href="/pricing">{t("links.pricing")}</Link>
        </nav>
        <nav aria-label={t("columns.learn")}>
          <p className="footer-label">{t("columns.learn")}</p>
          <Link href="/docs">{t("links.docs")}</Link>
          <Link href="/docs/automation">{t("links.automation")}</Link>
          <Link href="/blog">{t("links.blog")}</Link>
          <Link href="/demo">{t("links.demo")}</Link>
          <Link href="/tools/review-goal">{t("links.reviewGoal")}</Link>
        </nav>
        <nav aria-label={t("columns.account")}>
          <p className="footer-label">{t("columns.account")}</p>
          <Link href="/login">{t("links.signIn")}</Link>
          <Link href="/signup">{t("chrome.getStarted")}</Link>
        </nav>
        <nav aria-label={t("legal.links.legal")}>
          <p className="footer-label">{t("legal.links.legal")}</p>
          <Link href="/privacy">{t("legal.links.privacy")}</Link>
          <Link href="/terms">{t("legal.links.terms")}</Link>
          {source ? <a href={source}>{t("legal.links.source")}</a> : null}
        </nav>
      </div>
    </footer>
  );
}
