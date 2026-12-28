const RAW_HOOKS = new Set(["useTransition", "useActionState"]);
const HOLDS_THE_RAW_HOOKS = /^src\/ui\/state\//;

export const WORKS_BEFORE_SCRIPTS = ["src/features/access/google-button.tsx"];

const attribute = (element, name) => element.attributes.find((item) => item.type === "JSXAttribute" && item.name.name === name);

const isSearchForm = (element) => String(attribute(element, "method")?.value?.value).toLowerCase() === "get";

const nearestForm = (node) => {
  for (let parent = node.parent; parent; parent = parent.parent) {
    if (parent.type === "JSXElement" && ["form", "ActionForm"].includes(parent.openingElement.name.name)) return parent.openingElement;
  }
  return null;
};

const comesFromUseAnswer = (context, node) => {
  if (node.type !== "Identifier") return false;
  for (let scope = context.sourceCode.getScope(node); scope; scope = scope.upper) {
    const variable = scope.set.get(node.name);
    if (variable) return variable.defs.some((definition) => definition.node.init?.callee?.name === "useAnswer");
  }
  return false;
};

export const answersRule = {
  meta: {
    type: "problem",
    docs: { description: "Every action shows that it is running and says when no answer came" },
    messages: {
      hook: "A lost connection inside {{hook}} replaces the whole screen with the crash page. Use useWork or useAnswer from @/ui/state/use-work.",
      form: "A lost connection here replaces the whole screen with the crash page. Use ActionForm, or an action from useAnswer.",
      button: "This button does not show that the action is running. Use PendingButton from @/ui/state/action-form.",
    },
    schema: [],
  },
  create(context) {
    const file = context.filename.replaceAll("\\", "/").replace(/^.*?\/(?=src\/)/, "");
    if (HOLDS_THE_RAW_HOOKS.test(file)) return {};
    return {
      ImportSpecifier(node) {
        if (node.parent.source.value === "react" && RAW_HOOKS.has(node.imported.name)) context.report({ node, messageId: "hook", data: { hook: node.imported.name } });
      },
      JSXOpeningElement(node) {
        if (node.name.name === "form") {
          const action = attribute(node, "action")?.value;
          if (action?.type !== "JSXExpressionContainer" || isSearchForm(node) || WORKS_BEFORE_SCRIPTS.includes(file)) return;
          if (!comesFromUseAnswer(context, action.expression)) context.report({ node, messageId: "form" });
          return;
        }
        if (node.name.name !== "button" || attribute(node, "type")?.value?.value !== "submit" || attribute(node, "disabled") || attribute(node, "aria-busy") || attribute(node, "aria-disabled")) return;
        const form = nearestForm(node);
        if (form && !isSearchForm(form)) context.report({ node, messageId: "button" });
      },
    };
  },
};
