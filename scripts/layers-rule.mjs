import path from "node:path";

const MAY_NOT_REACH = {
  platform: ["ui", "features", "app"],
  ui: ["features", "app"],
};

export const STILL_CROSSING = [];

const layerOf = (file) => /^src\/(platform|ui|features|app)\//.exec(`${file}/`)?.[1];

const targetOf = (file, source) => {
  if (source.startsWith("@/")) return `src/${source.slice(2)}`;
  if (source.startsWith(".")) return path.posix.join(path.posix.dirname(file), source);
  return null;
};

export const layersRule = {
  meta: {
    type: "problem",
    docs: { description: "Keep every import pointing down: app, features, ui, platform" },
    messages: {
      up: "{{from}} is below {{to}} and may not import from it. Move the shared part down, or this file up.",
    },
    schema: [],
  },
  create(context) {
    const file = context.filename.replaceAll("\\", "/").replace(/^.*?\/(?=src\/)/, "");
    const from = layerOf(file);
    const forbidden = STILL_CROSSING.includes(file) ? [] : (MAY_NOT_REACH[from] ?? []);
    const checkSource = (node) => {
      if (typeof node.source?.value !== "string") return;
      const target = targetOf(file, node.source.value);
      const to = target && layerOf(target);
      if (to && forbidden.includes(to)) context.report({ node, messageId: "up", data: { from: `src/${from}`, to: `src/${to}` } });
    };
    return {
      ImportDeclaration: checkSource,
      ExportNamedDeclaration: checkSource,
      ExportAllDeclaration: checkSource,
      ImportExpression: checkSource,
      TSImportType: checkSource,
    };
  },
};
