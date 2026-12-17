export function usd(cents: number, locale: string): string {
  const whole = cents % 100 === 0;
  return `US$\u00a0${(cents / 100).toLocaleString(locale, { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: whole ? 0 : 2 })}`;
}
