"use client";

import { createContext, useContext, type ReactNode } from "react";

import type { HostedService } from "@/platform/hosted/state";

type CreditsInUse = { on: boolean; hosted: readonly HostedService[] };

const BillingContext = createContext<CreditsInUse>({ on: true, hosted: [] });

export function BillingProvider({ on, hosted = [], children }: { on: boolean; hosted?: readonly HostedService[]; children: ReactNode }) {
  return <BillingContext value={{ on, hosted }}>{children}</BillingContext>;
}

export function WhenBilling({ uses = [], children }: { uses?: HostedService | readonly HostedService[]; children: ReactNode }) {
  const { on, hosted } = useContext(BillingContext);
  return on || [uses].flat().some((service) => hosted.includes(service)) ? children : null;
}
