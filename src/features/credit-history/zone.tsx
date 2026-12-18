"use client";

import type { ReactNode } from "react";

import { useBrowserZone } from "@/ui/app/local-time";

export function ZoneInput() {
  return <input type="hidden" name="tz" value={useBrowserZone()} suppressHydrationWarning />;
}

export function ZoneLink({ href, className, children }: { href: string; className?: string; children: ReactNode }) {
  const zone = useBrowserZone();
  const joined = `${href}${href.includes("?") ? "&" : "?"}tz=${encodeURIComponent(zone)}`;
  return (
    <a className={className} href={joined} suppressHydrationWarning>
      {children}
    </a>
  );
}
