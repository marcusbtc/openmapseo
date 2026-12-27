import "server-only";

import { isBillingOn } from "@/platform/credits/mode";
import { loopbackBase } from "@/platform/google-business/google-request";

import { SERVES_INSTALLS } from "./role";

const HOSTED_ADDRESS = "https://openmapseo.com";

export function hostedAddress(): string {
  return new URL(loopbackBase(process.env.OPENMAPSEO_HOSTED_URL, HOSTED_ADDRESS)).origin;
}

export function hostedOffered(servesInstalls = SERVES_INSTALLS): boolean {
  return !servesInstalls && !isBillingOn();
}
