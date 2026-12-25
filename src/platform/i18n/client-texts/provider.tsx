"use client";

import { NextIntlClientProvider, type AbstractIntlMessages } from "next-intl";
import type { ReactNode } from "react";

import { APP_TIME_ZONE } from "../dates";
import type { Locale } from "../locale";

export function TextsProvider({ locale, messages, children }: { locale: Locale; messages: AbstractIntlMessages; children: ReactNode }) {
  return (
    <NextIntlClientProvider locale={locale} messages={messages} timeZone={APP_TIME_ZONE}>
      {children}
    </NextIntlClientProvider>
  );
}
