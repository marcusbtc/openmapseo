export const MAY_USE_THE_MAIN_BUSINESS = {
  "src/features/businesses/main-id.ts": "the one place that knows which business is the main one",
  "src/features/businesses/scoped-business.ts": "a person who chose no business starts on the main one",
  "src/features/businesses/new-business.ts": "the first business of an account becomes the main one",
  "src/platform/google-business/locations-selection.ts": "picks the next main business when the current one leaves the list",
  "src/platform/google-business/locations-store.ts": "keeps exactly one main business when the Google list changes",
  "src/app/app/layout.tsx": "marks the main business in the menu",
  "src/features/account-api/**": "a call without profile_id works on the main business",
  "src/features/onboarding/store.ts": "the setup replaces the main business only when it created it",
  "src/features/offers/store.ts": "an old list of the account belongs to the main business",
  "src/features/posts/post-business.ts": "posts without a business appear on the main one",
  "src/features/campaigns/campaign-business.ts": "campaigns of a business out of use appear on the main one",
  "src/features/reviews/review-scope.ts": "reviews without a known business appear on the main one",
  "src/features/sentiment/run.ts": "older reviews without a location belong to the main business",
  "src/features/reports/bug-report/bug-send.ts": "a bug report names the account by its main business",
};

const RESTRICTED = new Set(["mainBusinessId", "mainBusinessFor", "profileOrMain"]);
const FIRST = new Set(["findFirst", "findFirstOrThrow"]);
const NAMES_ONE = new Set(["id", "googleLocation", "placeId", "cid", "NOT"]);
const MARKS = new Set(["favorite", "primary"]);

const keyOf = (property) => (property.type === "Property" ? (property.key.name ?? property.key.value) : null);
const propertyOf = (node, name) => (node?.type === "ObjectExpression" ? node.properties.find((p) => keyOf(p) === name)?.value : undefined);
const unwrapped = (node) => (["AwaitExpression", "TSNonNullExpression", "TSAsExpression", "ChainExpression"].includes(node?.type) ? unwrapped(node.argument ?? node.expression) : node);

function mentions(node, wanted) {
  if (!node || typeof node !== "object") return false;
  if (Array.isArray(node)) return node.some((item) => mentions(item, wanted));
  if (typeof node.type !== "string") return false;
  if (wanted(node)) return true;
  return Object.entries(node).some(([key, value]) => key !== "parent" && mentions(value, wanted));
}

const mainOrder = (node) => (node.type === "Identifier" && node.name === "MAIN_FIRST") || keyOf(node) === "favorite";
const readsMark = (node) => (node.type === "MemberExpression" && MARKS.has(node.property.name)) || (node.type === "Property" && node.parent?.type === "ObjectPattern" && MARKS.has(keyOf(node)));

function method(call) {
  return call?.type === "CallExpression" && call.callee.type === "MemberExpression" ? call.callee.property.name : undefined;
}

function ordersMainFirst(call) {
  const input = call.arguments[0];
  return mentions(propertyOf(input, "orderBy"), mainOrder);
}

function anyBusiness(call) {
  const table = call.callee.object;
  if (table.type !== "MemberExpression" || table.property.name !== "googleProfile") return false;
  const where = propertyOf(call.arguments[0], "where");
  return where?.type === "ObjectExpression" && !where.properties.some((p) => p.type === "SpreadElement" || NAMES_ONE.has(keyOf(p)));
}

function looksUpMain(call) {
  const name = method(call);
  if (FIRST.has(name)) return ordersMainFirst(call) || anyBusiness(call);
  if (name !== "findMany") return false;
  const input = call.arguments[0];
  if (propertyOf(propertyOf(input, "where"), "favorite")) return true;
  return ordersMainFirst(call) && propertyOf(input, "take")?.value === 1;
}

const firstOfMainList = (node) => {
  const call = unwrapped(node);
  return method(call) === "findMany" && ordersMainFirst(call);
};

export const mainBusinessRule = {
  meta: {
    type: "problem",
    docs: { description: "Keep the lookup of the main business in the files that need it" },
    messages: {
      lookup: "Do not look up the main business here. Take the business of the page (businessScreen), of the action (businessForAction) or a required parameter. A file that really needs the main one goes in scripts/main-business-rule.mjs, with its reason.",
    },
    schema: [],
  },
  create(context) {
    const report = (node) => context.report({ node, messageId: "lookup" });
    return {
      ImportSpecifier(node) {
        if (RESTRICTED.has(node.imported.name)) report(node);
      },
      CallExpression(node) {
        if (looksUpMain(node) || (method(node) === "find" && mentions(node.arguments[0], readsMark))) report(node);
      },
      MemberExpression(node) {
        if (node.computed && node.property.value === 0 && firstOfMainList(node.object)) report(node);
      },
      VariableDeclarator(node) {
        if (node.id.type === "ArrayPattern" && firstOfMainList(node.init)) report(node);
      },
    };
  },
};
