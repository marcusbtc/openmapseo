"use server";

import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { publicUrl } from "@/platform/config";
import { planById, readPaygAmount } from "@/features/billing/offer";
import { PURCHASE_PATH, purchaseBack } from "@/features/billing/purchase";
import { createOfferCheckout, createPortalSession, type CheckoutOffer } from "@/features/billing/stripe/offer-checkout";
import { accountLocked } from "@/features/paywall/store";
import { userHasPermission } from "@/features/team/scope";
import { signedInUser } from "@/platform/auth/session";
import { currentLanguage } from "@/platform/i18n/server";

function offerOf(form: FormData): CheckoutOffer | "valor" | "pacote" {
  if (form.get("kind") === "payg") {
    const amountUsd = readPaygAmount(String(form.get("amount") ?? ""));
    return amountUsd === null ? "valor" : { kind: "payg", amountUsd };
  }
  const plan = planById(String(form.get("plan") ?? ""));
  return plan ? { kind: "plan", plan } : "pacote";
}

export async function payAction(form: FormData) {
  const user = await signedInUser();
  if (!user) redirect("/login");
  const fromApp = form.get("from") === "app";
  const back = purchaseBack({ locked: await accountLocked(user.accountId), fromApp });
  if (!(await userHasPermission(user.id, "gerirConta"))) redirect(`${back}?erro=papel`);
  const offer = offerOf(form);
  if (typeof offer === "string") redirect(`${back}?erro=${offer}`);
  const t = await getTranslations("offer");
  const checkout = await createOfferCheckout({
    offer,
    accountId: user.accountId,
    email: user.email,
    base: await publicUrl(),
    names: { fee: (percent) => t("feeItem", { percent }), credits: (credits) => t("creditsItem", { credits }) },
    locale: await currentLanguage(),
    fromApp,
  });
  if (!checkout.ok) redirect(`${back}?erro=${checkout.code}`);
  redirect(checkout.url);
}

export async function manageSubscriptionAction() {
  const user = await signedInUser();
  if (!user) redirect("/login");
  if (!(await userHasPermission(user.id, "gerirConta"))) redirect(`${PURCHASE_PATH}?erro=papel`);
  const portal = await createPortalSession(user.accountId, `${await publicUrl()}${PURCHASE_PATH}`, await currentLanguage());
  if (!portal.ok) redirect(`${PURCHASE_PATH}?erro=${portal.code}`);
  redirect(portal.url);
}
