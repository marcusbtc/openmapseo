const SELLING_FOLDERS = /^src\/features\/(billing|paywall)\//;
const SELLING_MODULE = /^stripe(\/|$)|^@\/features\/(billing|paywall)(\/|$)|^(\.\.\/)+(features\/)?(billing|paywall)(\/|$)/;
const PAYMENT_SETTING = /^STRIPE_/;

export const MAY_NAME_A_PAYMENT_SETTING = "src/platform/selling/account.ts";

const isForgotten = (node) => node.parent?.type === "UnaryExpression" && node.parent.operator === "delete";

const isEnvironment = (node) => node?.type === "MemberExpression" && node.object.name === "process" && node.property.name === "env";

export const noSellingRule = {
  meta: {
    type: "problem",
    docs: { description: "Keep payments, plans and locked screens out of the public app" },
    messages: {
      folder: "This folder sells. Payments, plans and locked screens belong to the hosted service, not to this repository.",
      module: "Do not import code that sells. Use src/platform/selling, src/features/credits or src/platform/credits.",
      setting: "Do not read a payment setting here. An install does not take payments.",
    },
    schema: [],
  },
  create(context) {
    const file = context.filename.replaceAll("\\", "/").replace(/^.*?\/(?=src\/|scripts\/)/, "");
    const checkSource = (node) => {
      if (typeof node.source?.value === "string" && SELLING_MODULE.test(node.source.value)) context.report({ node, messageId: "module" });
    };
    return {
      Program(node) {
        if (SELLING_FOLDERS.test(file)) context.report({ node, messageId: "folder" });
      },
      ImportDeclaration: checkSource,
      ExportNamedDeclaration: checkSource,
      ExportAllDeclaration: checkSource,
      ImportExpression: checkSource,
      MemberExpression(node) {
        if (file === MAY_NAME_A_PAYMENT_SETTING || isForgotten(node) || !isEnvironment(node.object)) return;
        if (PAYMENT_SETTING.test(String(node.property.name ?? node.property.value))) context.report({ node, messageId: "setting" });
      },
    };
  },
};
