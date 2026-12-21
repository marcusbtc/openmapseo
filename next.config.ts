import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

import { SECURITY_HEADERS, VIDEO_CACHE_HEADERS } from "./src/features/site/headers";
import { siteRewrite } from "./src/features/site/site-rewrite";

const withNextIntl = createNextIntlPlugin("./src/platform/i18n/request.ts");

const config: NextConfig = {
  typescript: { ignoreBuildErrors: true },
  images: { formats: ["image/avif", "image/webp"] },
  serverExternalPackages: ["better-sqlite3", "@prisma/adapter-better-sqlite3", "pg", "sharp"],
  experimental: { serverActions: { bodySizeLimit: "6mb" } },
  poweredByHeader: false,
  distDir: process.env.APP_DIST || ".next",
  async rewrites() {
    return { beforeFiles: [siteRewrite()], afterFiles: [], fallback: [] };
  },
  async headers() {
    return [
      { source: "/:path*", headers: [...SECURITY_HEADERS] },
      { source: "/videos/:path*", headers: [...VIDEO_CACHE_HEADERS] },
    ];
  },
};

export default withNextIntl(config);
