"use client";

import Link, { useLocalPath } from "@/features/site/local-link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";

const LINKS = [
  { href: "/", chave: "home" },
  { href: "/features", chave: "features" },
  { href: "/pricing", chave: "pricing" },
  { href: "/docs", chave: "docs" },
  { href: "/blog", chave: "blog" },
];

export function Nav() {
  const path = usePathname();
  const t = useTranslations("nav");
  const local = useLocalPath();
  return (
    <nav className="nav" aria-label={t("demo")}>
      {LINKS.map((link) => (
        <Link key={link.href} href={link.href} aria-current={path === local(link.href) ? "page" : undefined}>
          {t(link.chave)}
        </Link>
      ))}
    </nav>
  );
}
