"use server";

import { setPrimaryAction, type BusinessesResult } from "@/features/businesses/actions";

import { openPickedBusiness } from "./switch-result";

export async function switchHealthBusiness(profileId: string): Promise<BusinessesResult> {
  return openPickedBusiness(await setPrimaryAction(profileId));
}
