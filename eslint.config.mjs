import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";

import { ALLOWED_COMMENT } from "./scripts/allowed-comments.mjs";
import { answersRule } from "./scripts/answers-rule.mjs";
import { layersRule } from "./scripts/layers-rule.mjs";
import { mainBusinessRule, MAY_USE_THE_MAIN_BUSINESS } from "./scripts/main-business-rule.mjs";
import { noSellingRule } from "./scripts/no-selling-rule.mjs";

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

const EMPTY_UPSERT = {
  selector: "CallExpression[callee.property.name='upsert'] > ObjectExpression > Property[key.name='update'] > ObjectExpression[properties.length=0]",
  message: "On Postgres, an upsert with nothing to update reads and then creates, so one of two simultaneous requests fails. Write a field in update.",
};

const eslintConfig = defineConfig([
  ...nextVitals,
  {
    files: ["**/*.{js,jsx,mjs,cjs,ts,tsx,mts,cts}"],
    ignores: ["src/generated/**"],
    plugins: { local: { rules: { "no-comments": noComments, layers: layersRule, answers: answersRule, "main-business": mainBusinessRule, "no-selling": noSellingRule } } },
    rules: { "local/no-comments": "error", "no-restricted-syntax": ["error", EMPTY_UPSERT] },
  },
  {
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["**/*.test.{ts,tsx}", ...Object.keys(MAY_USE_THE_MAIN_BUSINESS)],
    rules: { "local/main-business": "error" },
  },
  {
    files: ["src/**/*.{ts,tsx}"],
    rules: { "local/layers": "error" },
  },
  {
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["**/*.test.{ts,tsx}"],
    rules: { "local/answers": "error" },
  },
  {
    files: ["src/**/*.{ts,tsx}", "scripts/**/*.{mjs,mts}"],
    rules: { "local/no-selling": "error" },
  },
  {
    files: ["src/**/*.{ts,tsx}", "scripts/**/*.{mjs,mts}", "extension/**/*.js"],
    ignores: ["**/*.test.{ts,tsx,js}"],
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
