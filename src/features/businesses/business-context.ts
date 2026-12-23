"use client";

import { createContext, useContext } from "react";

export type MenuBusiness = { id: string; name: string; city: string | null; primary: boolean };
export type CurrentBusiness = { businesses: MenuBusiness[]; current: MenuBusiness | null };

export const CurrentBusinessContext = createContext<CurrentBusiness>({ businesses: [], current: null });

export function useCurrentBusiness(): CurrentBusiness {
  return useContext(CurrentBusinessContext);
}
