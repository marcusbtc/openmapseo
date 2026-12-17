import type { Metadata } from "next";
import type { ReactNode } from "react";

import { sharedLinkMetadata } from "@/features/reports/shared-missing";

export function generateMetadata(): Promise<Metadata> {
  return sharedLinkMetadata();
}

export default function SharedLinkLayout({ children }: { children: ReactNode }) {
  return children;
}
