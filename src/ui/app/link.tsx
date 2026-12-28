"use client";

import NextLink, { useLinkStatus } from "next/link";
import type { ComponentProps } from "react";

import { withBusiness } from "@/ui/app/business-address";
import { useCurrentBusiness } from "@/ui/app/business-context";
import { useOpening } from "@/ui/state/use-work";

function Opening() {
  useOpening(useLinkStatus().pending);
  return null;
}

export default function Link({ href, children, ...props }: ComponentProps<typeof NextLink>) {
  const { current } = useCurrentBusiness();
  return (
    <NextLink href={typeof href === "string" ? withBusiness(href, current?.id ?? null) : href} {...props}>
      {children}
      <Opening />
    </NextLink>
  );
}
