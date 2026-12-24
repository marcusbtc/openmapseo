import type { ReactNode } from "react";

import Link from "@/ui/app/link";

export function HeroAction({ href, children }: { href: string; children: ReactNode }) {
  return href.startsWith("/api/") ? (
    <a className="oml-btn" href={href}>
      {children}
    </a>
  ) : (
    <Link className="oml-btn" href={href}>
      {children}
    </Link>
  );
}
