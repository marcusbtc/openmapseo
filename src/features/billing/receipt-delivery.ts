import "server-only";

import { receiptEmail } from "@/features/billing/receipt";
import type { CreditedPurchase } from "@/features/billing/stripe/credit";
import { publicUrl } from "@/platform/config";
import { db } from "@/platform/db/db";
import { sendEmail } from "@/platform/email";

const APP_ROUTE = "/app";

export async function sendPurchaseReceipt(purchase: CreditedPurchase, paidAt = new Date()): Promise<void> {
  try {
    const account = await db.account.findUnique({
      where: { id: purchase.accountId },
      select: { email: true, users: { where: { role: "dono" }, orderBy: { createdAt: "asc" }, take: 1, select: { name: true, email: true } } },
    });
    const owner = account?.users[0];
    const to = owner?.email || account?.email || purchase.customerEmail;
    if (!to) return;
    const base = await publicUrl().catch(() => "");
    const content = receiptEmail({
      locale: purchase.locale,
      name: owner?.name ?? "",
      credits: purchase.credits,
      cents: purchase.cents,
      balance: purchase.balance,
      paidAt,
      reference: purchase.sessionId,
      link: base ? `${base}${APP_ROUTE}` : null,
    });
    await sendEmail(to, content.subject, content.html, { text: content.text });
  } catch (error) {
    console.error("[billing] could not send the receipt", error);
  }
}
