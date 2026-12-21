import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";

const ALLOWED_COMMENT = /^\s*(eslint-disable|eslint-enable|eslint-disable-next-line|eslint-disable-line|eslint\s+[\w@/-]+:|global\s|@ts-(expect-error|ignore|nocheck|check)\b|prettier-ignore\b|[#@]__PURE__|turbopackIgnore:|turbopackOptional:|webpackIgnore:|webpackChunkName:|@jsxImportSource\s|istanbul ignore\b|c8 ignore\b)|^!.*(@license|Copyright|SPDX-License-Identifier)|^\/\s*<reference\s/;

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

const PUBLIC_SITE_BEING_REWRITTEN = ["src/features/site/**", "src/app/(site)/**"];

const eslintConfig = defineConfig([
  ...nextVitals,
  {
    files: ["**/*.{js,jsx,mjs,cjs,ts,tsx,mts,cts}"],
    ignores: ["src/generated/**"],
    plugins: { local: { rules: { "no-comments": noComments } } },
    rules: { "local/no-comments": "error" },
  },
  {
    files: ["src/**/*.{ts,tsx}", "scripts/**/*.{mjs,mts}", "extension/**/*.js"],
    ignores: ["**/*.test.{ts,tsx,js}", ...PUBLIC_SITE_BEING_REWRITTEN],
    rules: {
      "max-lines": ["error", { max: 400 }],
      "max-lines-per-function": ["error", { max: 150, IIFEs: true }],
    },
  },
  {
    files: ["**/*.test.{ts,tsx,js}"],
    rules: { "max-lines": ["error", { max: 600 }] },
  },
  globalIgnores(["src/generated/**", ".next/**", "out/**", "build/**", "next-env.d.ts", "scripts/**/*.d.mts", ".agents/plugins/**"]),
]);

export default eslintConfig;
