import type { PriceItem } from "@/features/gbp/prices";
import { usesHosted, type HostedService } from "@/platform/hosted/state";

const SERVICES: Partial<Record<PriceItem, readonly HostedService[]>> = {
  conectar: [],
  monitorMes: [],
  protecaoMes: [],
  alertEmail: [],
  rascunhoIaNossa: ["text"],
  postImage: ["image"],
  competitorReviewThemes: ["data", "text"],
};

export function runsOnHosted(item: PriceItem): boolean {
  return (SERVICES[item] ?? ["data"]).some(usesHosted);
}
