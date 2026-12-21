import node from "@astrojs/node";
import { defineConfig, fontProviders } from "astro/config";
import { fileURLToPath } from "node:url";

const repo = fileURLToPath(new URL("../", import.meta.url));
const font = (path) => `${repo}public/fonts/${path}`;

export default defineConfig({
  output: "server",
  adapter: node({ mode: "standalone" }),
  devToolbar: { enabled: false },
  vite: {
    resolve: { alias: { "@": `${repo}src` } },
    server: { fs: { allow: [repo] } },
  },
  fonts: [
    {
      provider: fontProviders.local(),
      name: "Geist",
      cssVariable: "--font-geist",
      fallbacks: ["system-ui", "sans-serif"],
      display: "swap",
      options: { variants: [{ src: [font("geist/variable.woff2")], weight: "100 900", style: "normal" }] },
    },
    {
      provider: fontProviders.local(),
      name: "Geist Mono",
      cssVariable: "--font-geist-mono",
      fallbacks: ["ui-monospace", "monospace"],
      display: "swap",
      options: { variants: [{ src: [font("geist-mono/400-normal.woff2")], weight: "100 900", style: "normal" }] },
    },
  ],
});
