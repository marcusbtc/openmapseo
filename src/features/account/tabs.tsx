import Link from "next/link";

import { roleLinks } from "@/features/admin/admin";

const TABS = [
  { href: "/app/account", key: "conta" },
  { href: "/app/settings", key: "ajustes" },
  { href: "/app/extension", key: "extensao" },
] as const;

export function AccountTabs({ atual: current, conta: account, ajustes: settings, extensao: extension, aria, admin = false }: { atual: (typeof TABS)[number]["href"]; conta: string; ajustes: string; extensao: string; aria: string; admin?: boolean }) {
  const label = { conta: account, ajustes: settings, extensao: extension };
  const tabs = roleLinks(TABS, admin);
  if (tabs.length < 2) return null;
  return (
    <nav className="oml-seg" aria-label={aria}>
      {tabs.map((a) => (
        <Link key={a.href} href={a.href} aria-current={a.href === current ? "page" : undefined}>
          {label[a.key]}
        </Link>
      ))}
    </nav>
  );
}
