"use client";

import { useRouter } from "next/navigation";
import type { ComponentProps } from "react";

import { setPrimaryAction } from "@/features/businesses/actions";
import { PrimaryPicker } from "@/features/businesses/main-business";

import { openPickedBusiness } from "./switch-result";

export function HealthPicker(props: Omit<ComponentProps<typeof PrimaryPicker>, "swap">) {
  const router = useRouter();
  return <PrimaryPicker {...props} swap={async (profileId) => openPickedBusiness(await setPrimaryAction(profileId), (href) => router.replace(href))} />;
}
