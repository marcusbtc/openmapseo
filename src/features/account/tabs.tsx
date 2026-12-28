import Link from "next/link";

import { roleLinks } from "@/features/admin/admin";

const TABS = [
  { href: "/app/account", key: "conta" },
  { href: "/app/settings", key: "ajustes" },
  { href: "/app/extension", key: "extensao" },
] as const;

export function AccountTabs({ current, account, settings, extension, aria, admin = false }: { current: (typeof TABS)[number]["href"]; account: string; settings: string; extension: string; aria: string; admin?: boolean }) {
  const label = { conta: account, ajustes: settings, extensao: extension };
  const tabs = roleLinks(TABS, admin);
  if (tabs.length < 2) return null;
  return (
    <nav className="oml-seg cx-account-tabs" aria-label={aria}>
      {tabs.map((a) => (
        <Link key={a.href} href={a.href} aria-current={a.href === current ? "page" : undefined}>
          {label[a.key]}
        </Link>
      ))}
    </nav>
  );
}
