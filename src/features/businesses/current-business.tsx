"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { startTransition, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";

import { chooseBusinessAction } from "@/features/businesses/actions";
import { businessInAddress, pickedAddress } from "@/ui/app/business-address";
import { CurrentBusinessContext, type MenuBusiness } from "@/ui/app/business-context";
import { useWork } from "@/ui/state/use-work";

const TAB_KEY = "app:business";
const TAB_EVENT = "openmapseo-business";

function businessOfTab(): string | null {
  try {
    return sessionStorage.getItem(TAB_KEY);
  } catch {
    return null;
  }
}

function subscribeToTab(notify: () => void) {
  window.addEventListener(TAB_EVENT, notify);
  return () => window.removeEventListener(TAB_EVENT, notify);
}

function keepInTab(businessId: string): void {
  if (businessOfTab() === businessId) return;
  try {
    sessionStorage.setItem(TAB_KEY, businessId);
  } catch {
  }
  window.dispatchEvent(new Event(TAB_EVENT));
}

export function BusinessProvider({ businesses, saved, children }: { businesses: MenuBusiness[]; saved: string | null; children: ReactNode }) {
  const pathname = usePathname() ?? "";
  const query = useSearchParams();
  const inTab = useSyncExternalStore(subscribeToTab, businessOfTab, () => null);
  const named = businessInAddress(pathname, query);
  const find = (id: string | null) => businesses.find((business) => business.id === id) ?? null;
  const current = named === null ? (find(inTab) ?? find(saved)) : find(named);
  const opened = named === null ? null : (current?.id ?? null);

  useEffect(() => {
    if (opened) keepInTab(opened);
  }, [opened]);

  const value = useMemo(() => ({ businesses, current }), [businesses, current]);
  return <CurrentBusinessContext value={value}>{children}</CurrentBusinessContext>;
}

export function useBusinessChoice(onChosen?: () => void) {
  const pathname = usePathname() ?? "";
  const query = useSearchParams();
  const router = useRouter();
  const [choosing, startChoosing] = useWork();
  const [failed, setFailed] = useState(false);

  const choose = (businessId: string) =>
    startChoosing(async () => {
      const saved = await chooseBusinessAction(businessId).catch(() => ({ ok: false }));
      startTransition(() => {
        setFailed(!saved.ok);
        if (!saved.ok) return;
        onChosen?.();
        const address = pickedAddress(pathname, query, businessId);
        if (address) {
          router.push(address);
          return;
        }
        keepInTab(businessId);
        router.refresh();
      });
    });

  return { choose, choosing, failed };
}
