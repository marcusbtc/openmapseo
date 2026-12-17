import Link from "next/link";

import { roleLinks } from "@/features/admin/admin";

const TABS = [
  { href: "/app/account", chave: "conta" },
  { href: "/app/settings", chave: "ajustes" },
  { href: "/app/extension", chave: "extensao" },
] as const;

export function AccountTabs({ atual, conta, ajustes, extensao, aria, admin = false }: { atual: (typeof TABS)[number]["href"]; conta: string; ajustes: string; extensao: string; aria: string; admin?: boolean }) {
  const label = { conta, ajustes, extensao };
  const tabs = roleLinks(TABS, admin);
  if (tabs.length < 2) return null;
  return (
    <nav className="oml-seg" aria-label={aria}>
      {tabs.map((a) => (
        <Link key={a.href} href={a.href} aria-current={a.href === atual ? "page" : undefined}>
          {label[a.chave]}
        </Link>
      ))}
    </nav>
  );
}
