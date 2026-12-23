import { redirect } from "next/navigation";

import type { BusinessesResult } from "@/features/businesses/actions";

import { healthHref } from "./history-model";

export function openPickedBusiness(result: BusinessesResult): BusinessesResult {
  if (result.ok) redirect(healthHref({}));
  return result;
}
