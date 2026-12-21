import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";

import { ALLOWED_COMMENT } from "./scripts/allowed-comments.mjs";

const noComments = {
  meta: {
    type: "problem",
    docs: { description: "Disallow code comments, except tool directives" },
    messages: { comment: "Code comments are not allowed. Remove it, or make the code say it." },
    schema: [],
  },
  create(context) {
    return {
      Program() {
        for (const comment of context.sourceCode.getAllComments()) {
          if (comment.type === "Shebang" || ALLOWED_COMMENT.test(comment.value)) continue;
          context.report({ loc: comment.loc, messageId: "comment" });
        }
      },
    };
  },
};

const OVER_THE_LIMIT_UNTIL_THE_SITE_WORK_ENDS = ["src/features/site/landing.tsx", "scripts/site-baseline.mjs"];

const eslintConfig = defineConfig([
  ...nextVitals,
  {
    files: ["**/*.{js,jsx,mjs,cjs,ts,tsx,mts,cts}"],
    ignores: ["src/generated/**"],
    plugins: { local: { rules: { "no-comments": noComments } } },
    rules: { "local/no-comments": "error" },
  },
  {
    files: ["site/**"],
    rules: { "@next/next/no-location-assign-relative-destination": "off" },
  },
  {
    files: ["src/**/*.{ts,tsx}", "site/src/**/*.ts", "scripts/**/*.{mjs,mts}", "extension/**/*.js"],
    ignores: ["**/*.test.{ts,tsx,js}", ...OVER_THE_LIMIT_UNTIL_THE_SITE_WORK_ENDS],
    rules: {
      "max-lines": ["error", { max: 400 }],
      "max-lines-per-function": ["error", { max: 150, IIFEs: true }],
    },
  },
  {
    files: ["**/*.test.{ts,tsx,js}"],
    rules: { "max-lines": ["error", { max: 600 }] },
  },
  globalIgnores(["src/generated/**", ".next/**", "site/dist/**", "site/.astro/**", "out/**", "build/**", "next-env.d.ts", "scripts/**/*.d.mts", ".agents/plugins/**"]),
]);

export default eslintConfig;
