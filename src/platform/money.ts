declare const brandMicroUsd: unique symbol;
declare const brandCredits: unique symbol;

export type MicroUsd = number & { readonly [brandMicroUsd]: true };
export type Credits = number & { readonly [brandCredits]: true };

export function microUsd(value: number): MicroUsd {
  if (!Number.isInteger(value) || value < 0) throw new TypeError("MicroUsd requires an integer >= 0");
  return value as MicroUsd;
}

export function credits(value: number): Credits {
  if (!Number.isInteger(value) || value < 0) throw new TypeError("Credits requires an integer >= 0");
  return value as Credits;
}

export function dollarsToMicroUsd(dollars: number): MicroUsd {
  if (!Number.isFinite(dollars) || dollars < 0) throw new TypeError("invalid dollar amount");
  return microUsd(Math.round(dollars * 1_000_000));
}
