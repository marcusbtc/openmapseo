import type { ReactNode } from "react";

import { withBusiness } from "@/features/businesses/address";
import Link from "@/ui/app/link";

export function OpenProfile({ profileId, href, className, label, children }: { profileId: string | null; href: string; className: string; label?: string; children: ReactNode }) {
  return (
    <Link className={className} href={withBusiness(href, profileId)} aria-label={label}>
      {children}
    </Link>
  );
}
