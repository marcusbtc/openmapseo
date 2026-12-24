import type { ReactNode } from "react";

import Link from "@/ui/app/link";

export function HeroAction({ href, secondary = false, children }: { href: string; secondary?: boolean; children: ReactNode }) {
  const look = secondary ? "oml-btn2" : "oml-btn";
  return href.startsWith("/api/") ? (
    <a className={look} href={href}>
      {children}
    </a>
  ) : (
    <Link className={look} href={href}>
      {children}
    </Link>
  );
}
