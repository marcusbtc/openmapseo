import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

import { buildMessages, watchMessages } from "./scripts/messages.mjs";
import { SECURITY_HEADERS } from "./src/features/site/headers";
import { SITE_HEADER_RULES, SITE_REWRITES } from "./src/platform/public-site/config";

buildMessages(process.cwd());
if (process.env.NODE_ENV === "development") watchMessages(process.cwd());

const withNextIntl = createNextIntlPlugin("./src/platform/i18n/request.ts");

const config: NextConfig = {
  typescript: { ignoreBuildErrors: true },
  images: { formats: ["image/avif", "image/webp"] },
  serverExternalPackages: ["better-sqlite3", "@prisma/adapter-better-sqlite3", "pg", "sharp"],
  experimental: { agentUpgrade: false, staleTimes: { static: 30 }, serverActions: { bodySizeLimit: "6mb" } },
  poweredByHeader: false,
  distDir: process.env.APP_DIST || ".next",
  async redirects() {
    return [
      { source: "/app/campaigns/:path*", destination: "/app/grid/scheduled/:path*", permanent: true },
      { source: "/app/citations/build/:path*", destination: "/app/citations", permanent: false },
      { source: "/app/prospect-proposals/:path*", destination: "/app/pre-analysis", permanent: true },
    ];
  },
  async rewrites() {
    return { beforeFiles: SITE_REWRITES, afterFiles: [], fallback: [] };
  },
  async headers() {
    return [{ source: "/:path*", headers: [...SECURITY_HEADERS] }, ...SITE_HEADER_RULES];
  },
};

export default withNextIntl(config);
