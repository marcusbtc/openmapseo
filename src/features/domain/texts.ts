import type { getTranslations } from "next-intl/server";

export type DomainTexts = Awaited<ReturnType<typeof getTranslations<"app.domain">>>;

export const linkAnchor = (index: number) => `dom-link-${index}`;
