"use client";

import NextLink from "next/link";
import { useLocale } from "next-intl";
import type { ComponentProps } from "react";

import { DEFAULT_LOCALE, isLocale } from "@/platform/i18n/locale";
import { localizedPath } from "@/features/site/locale-route";

export function useLocalPath() {
  const active = useLocale();
  const locale = isLocale(active) ? active : DEFAULT_LOCALE;
  return (href: string) => (href.startsWith("/") ? localizedPath(href, locale) : href);
}

export default function LinkLocal({ href, ...resto }: ComponentProps<typeof NextLink>) {
  const local = useLocalPath();
  const destination =
    typeof href === "string"
      ? local(href)
      : typeof href.pathname === "string"
        ? { ...href, pathname: local(href.pathname) }
        : href;
  return <NextLink href={destination} {...resto} />;
}
