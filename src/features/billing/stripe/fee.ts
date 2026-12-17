const MAX_FEE_PERCENT = 30;

export function feePercent(value: string | undefined = process.env.STRIPE_FEE_PERCENT): number {
  const raw = value?.trim() ?? "";
  if (!/^[0-9]{1,2}$/.test(raw)) return 0;
  const percent = Number(raw);
  return percent <= MAX_FEE_PERCENT ? percent : 0;
}

export function feeCents(cents: number, percent: number): number {
  return Math.round((cents * percent) / 100);
}

export function checkoutTotalCents(cents: number, percent: number): number {
  return cents + feeCents(cents, percent);
}
