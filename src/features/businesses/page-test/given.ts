import { createRequire } from "node:module";

type Runtime = Pick<typeof import("react/jsx-runtime"), "Fragment" | "jsx" | "jsxs">;
export type Given = { to: string; prop: string; value: unknown };

const real = createRequire(import.meta.url)("react/jsx-runtime") as Runtime;
const given: Given[] = [];

function note(type: unknown, props: unknown): void {
  if (typeof type === "string" || typeof type === "symbol") return;
  const { displayName, name, $$typeof } = type as { displayName?: string; name?: string; $$typeof?: symbol };
  if ($$typeof === Symbol.for("react.context")) return;
  for (const [prop, value] of Object.entries((props ?? {}) as Record<string, unknown>)) given.push({ to: displayName ?? name ?? "component", prop, value });
}

export const { Fragment } = real;

export const jsx: Runtime["jsx"] = (type, props, key) => {
  note(type, props);
  return real.jsx(type, props, key);
};

export const jsxs: Runtime["jsxs"] = (type, props, key) => {
  note(type, props);
  return real.jsxs(type, props, key);
};

export async function givenIn<T>(run: () => Promise<T>): Promise<{ result: T; given: Given[] }> {
  given.length = 0;
  const result = await run();
  return { result, given: [...given] };
}

export function mentions(value: unknown, text: string): boolean {
  if (typeof value === "string") return value.includes(text);
  if (typeof value !== "object" || value === null || "$$typeof" in value || value instanceof Promise) return false;
  return Object.values(value).some((item) => mentions(item, text));
}
