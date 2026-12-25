import "server-only";

import type { ReactNode } from "react";

export const regularPriceTemplate: () => Promise<string> = async () => "";

export const chosenOfferText: (pack: string | undefined) => Promise<string | null> = async () => null;

export const LockedExtension: () => Promise<ReactNode> = async () => null;
