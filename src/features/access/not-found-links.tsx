"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function insideApp(path: string | null): boolean {
  return path === "/app" || Boolean(path?.startsWith("/app/"));
}

export function NotFoundLinks({ home, app }: { home: string; app: string }) {
  const path = usePathname();
  return (
    <nav className="ac-footer ac-exits">
      {insideApp(path) ? (
        <Link href="/app" className="ac-back">
          {app}
        </Link>
      ) : null}
      <Link prefetch={false} href="/" className="ac-back">
        {home}
      </Link>
    </nav>
  );
}
