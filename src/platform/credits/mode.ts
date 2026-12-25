export function isBillingOn(): boolean {
  return process.env.BILLING?.trim().toLowerCase() !== "off";
}
