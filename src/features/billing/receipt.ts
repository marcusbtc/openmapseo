import { composeEmail, type EmailContent } from "@/platform/email-content";
import { parseLocale } from "@/platform/i18n/locale";
import { translator } from "@/platform/i18n/translator";

const LATIN_AMERICAN_SPANISH = "es-419";

export type ReceiptInput = {
  locale: string;
  name: string;
  credits: number;
  cents: number;
  balance: number;
  paidAt: Date;
  reference: string;
  link: string | null;
};

export function receiptEmail(input: ReceiptInput): EmailContent {
  const locale = parseLocale(input.locale);
  const t = translator(locale, "servidor.receipt");
  const region = locale === "es" ? LATIN_AMERICAN_SPANISH : locale;
  const count = new Intl.NumberFormat(region);
  const amount = new Intl.NumberFormat(region, { style: "currency", currency: "USD" }).format(input.cents / 100);
  const date = `${new Intl.DateTimeFormat(region, { dateStyle: "long", timeStyle: "short", timeZone: "UTC" }).format(input.paidAt)} UTC`;
  const credits = count.format(input.credits);
  return composeEmail(t("subject", { credits }), [
    ...(input.name ? [t("hello", { name: input.name })] : []),
    t("body"),
    { lines: [t("credits", { credits }), t("paid", { amount }), t("balance", { balance: count.format(input.balance) }), t("date", { date }), t("reference", { reference: input.reference })] },
    ...(input.link ? [{ link: input.link, label: t("link") }] : []),
  ]);
}
