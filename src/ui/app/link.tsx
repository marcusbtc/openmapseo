"use client";

import NextLink from "next/link";
import type { ComponentProps } from "react";

import { withBusiness } from "@/features/businesses/address";
import { useCurrentBusiness } from "@/features/businesses/business-context";

export default function Link({ href, ...props }: ComponentProps<typeof NextLink>) {
  const { current } = useCurrentBusiness();
  return <NextLink href={typeof href === "string" ? withBusiness(href, current?.id ?? null) : href} {...props} />;
}
