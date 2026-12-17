import type { MetadataRoute } from "next";

import { publicOrigin } from "@/features/site/public";

export const dynamic = "force-dynamic";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/" },
    sitemap: `${publicOrigin()}/sitemap.xml`,
  };
}
