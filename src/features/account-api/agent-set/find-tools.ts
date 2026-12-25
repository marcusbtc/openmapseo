import { z } from "zod";

import { defineAction, type AccountAction } from "../action";
import { inputJsonSchema } from "../tools";

export const FIND_TOOLS = "find_tools";
export const USE_TOOL = "use_tool";
export const USE_READ_TOOL = "use_read_tool";

const SHOWN = 8;
const NAME_WEIGHT = 4;
const FIELD_WEIGHT = 1.5;
const NOISE = new Set(["a", "an", "the", "of", "to", "for", "in", "on", "and", "or", "my", "with", "all", "from", "by", "is", "it", "that", "this"]);

const stem = (word: string) => word.replace(/(ings?|ed|es|s|e)$/, "");
const wordsOf = (text: string) => (text.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter((word) => !NOISE.has(word)).map(stem).filter((word) => word.length > 1);

type Indexed = { action: AccountAction; weights: Map<string, number> };

function indexed(action: AccountAction): Indexed {
  const weights = new Map<string, number>();
  const add = (text: string, weight: number) => {
    for (const word of new Set(wordsOf(text))) weights.set(word, Math.max(weight, weights.get(word) ?? 0));
  };
  add(action.name.replace(/_/g, " "), NAME_WEIGHT);
  add(Object.keys(action.input.shape).join(" ").replace(/_/g, " "), FIELD_WEIGHT);
  add(action.description, 1);
  return { action, weights };
}

export function searchActions(actions: readonly AccountAction[], query: string): AccountAction[] {
  const index = actions.map(indexed);
  const words = [...new Set(wordsOf(query))];
  const rarity = new Map(words.map((word) => [word, Math.log(1 + index.length / (1 + index.filter(({ weights }) => weights.has(word)).length))]));
  return index
    .map(({ action, weights }) => ({ action, score: words.reduce((sum, word) => sum + (weights.get(word) ?? 0) * rarity.get(word)!, 0) }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, SHOWN)
    .map(({ action }) => action);
}

const definition = z.object({ name: z.string(), description: z.string(), use: z.enum([USE_TOOL, USE_READ_TOOL]), inputSchema: z.record(z.string(), z.unknown()) });

export function findToolsAction(actionsOf: (context: Parameters<AccountAction["run"]>[0]) => Promise<AccountAction[]>, topics: string): AccountAction {
  return defineAction({
    name: FIND_TOOLS,
    description: `Search the other tools of this server when no listed tool does the job. ${topics} Send a few English words for the action and the thing, such as "pause campaign". Answers the ${SHOWN} closest tools with their input; run one with use_read_tool when it only reads, or use_tool when it changes something.`,
    scope: "any",
    method: "GET",
    path: "/tools",
    input: z.object({ query: z.string().min(2).max(200) }),
    output: z.object({ tools: z.array(definition), hint: z.string().optional() }),
    async run(context, args) {
      const found = searchActions(await actionsOf(context), String(args.query));
      const tools = found.map((action) => ({ name: action.name, description: action.description, use: action.method === "GET" ? (USE_READ_TOOL as typeof USE_READ_TOOL) : (USE_TOOL as typeof USE_TOOL), inputSchema: inputJsonSchema(action) }));
      return tools.length ? { tools } : { tools, hint: "Nothing matched. Try other English words for the action and the thing." };
    },
  });
}

const useInput = z.object({ name: z.string().min(1).max(64).describe("Tool name from find_tools."), arguments: z.record(z.string(), z.unknown()).default({}).describe("Input of that tool, as in its inputSchema.") });
const runByTheServer = () => Promise.reject(new Error("The MCP server runs the named tool"));

export const useReadToolAction = defineAction({
  name: USE_READ_TOOL,
  description: "Run a tool found with find_tools that only reads. It changes nothing and spends nothing.",
  scope: "any",
  method: "GET",
  path: "/tools/read",
  input: useInput,
  output: z.object({}),
  run: runByTheServer,
});

export const useToolAction = defineAction({
  name: USE_TOOL,
  description: "Run a tool found with find_tools that changes something, spends credits or publishes. The rules in the description of that tool hold: say what it costs and wait for a yes before it spends credits.",
  scope: "any",
  method: "POST",
  path: "/tools/run",
  destructive: true,
  input: useInput,
  output: z.object({}),
  run: runByTheServer,
});
