import type { BusinessesResult } from "@/features/businesses/actions";

export function openPickedBusiness(result: BusinessesResult, open: (href: string) => void): BusinessesResult {
  if (result.ok) open("/app/health");
  return result;
}
