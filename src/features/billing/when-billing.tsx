"use client";

import { createContext, useContext, type ReactNode } from "react";

const BillingContext = createContext(true);

export function BillingProvider({ on, children }: { on: boolean; children: ReactNode }) {
  return <BillingContext value={on}>{children}</BillingContext>;
}

export function WhenBilling({ children }: { children: ReactNode }) {
  return useContext(BillingContext) ? children : null;
}
