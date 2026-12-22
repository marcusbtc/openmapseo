import Link from "next/link";
import type { ReactNode } from "react";

import { SwitchClient } from "@/features/team/switch-client";

export type ProfileOpener = { activeId: string | null; canSwitch: boolean };

export function OpenProfile({
  opener,
  profileId,
  href,
  className,
  label,
  fallback = null,
  children,
}: {
  opener: ProfileOpener;
  profileId: string | null;
  href: string;
  className: string;
  label?: string;
  fallback?: ReactNode;
  children: ReactNode;
}) {
  if (profileId === null || profileId === opener.activeId)
    return (
      <Link className={className} href={href} aria-label={label}>
        {children}
      </Link>
    );
  if (!opener.canSwitch) return fallback;
  return (
    <SwitchClient perfilId={profileId} destination={href} className={className} label={label}>
      {children}
    </SwitchClient>
  );
}
