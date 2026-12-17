import { MONTHLY_PLANS, PAY_AS_YOU_GO, paygCredits } from "@/features/billing/offer";

import { publicOrigin } from "@/features/site/public";

export function JsonLd() {
  const origin = publicOrigin();
  const data = {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: "Open Map SEO",
    applicationCategory: "BusinessApplication",
    url: `${origin}/demo`,
    offers: [
      ...MONTHLY_PLANS.map((plan) => ({
        "@type": "Offer",
        priceCurrency: "USD",
        price: (plan.usdCents / 100).toFixed(0),
        description: `${plan.credits} credits per month`,
      })),
      {
        "@type": "Offer",
        priceCurrency: "USD",
        price: String(PAY_AS_YOU_GO.minUsd),
        description: `${paygCredits(PAY_AS_YOU_GO.minUsd)} credits, pay as you go`,
      },
    ],
  };
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data) }} />;
}
