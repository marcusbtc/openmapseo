import type { z } from "zod";

type Issue = z.core.$ZodIssue;

const TYPE_NAMES: Record<string, string> = {
  string: "a string",
  number: "a number",
  int: "an integer",
  bigint: "an integer",
  boolean: "true or false",
  array: "a list",
  object: "an object",
  date: "a date",
};

function valueAt(raw: unknown, path: readonly PropertyKey[]): unknown {
  let current = raw;
  for (const part of path) {
    if (current === null || typeof current !== "object") return undefined;
    current = (current as Record<PropertyKey, unknown>)[part];
  }
  return current;
}

function typeName(expected: string): string {
  return TYPE_NAMES[expected] ?? expected;
}

function listOf(values: readonly unknown[]): string {
  const shown = values.map((value) => JSON.stringify(value));
  return shown.length < 2 ? (shown[0] ?? "") : `${shown.slice(0, -1).join(", ")} or ${shown.at(-1)}`;
}

function sizeRule(issue: Extract<Issue, { code: "too_big" | "too_small" }>): string {
  const big = issue.code === "too_big";
  const limit = Number(big ? (issue as { maximum: number | bigint }).maximum : (issue as { minimum: number | bigint }).minimum);
  const inclusive = issue.inclusive !== false;
  if (issue.origin === "string") {
    if (!big && limit === 1) return "must not be empty";
    return `must be ${big ? "at most" : "at least"} ${limit} characters long`;
  }
  if (issue.origin === "array" || issue.origin === "set") {
    if (!big && limit === 1) return "must have at least one item";
    return `must have ${big ? "at most" : "at least"} ${limit} items`;
  }
  if (inclusive) return `must be ${big ? "at most" : "at least"} ${limit}`;
  return `must be ${big ? "less" : "more"} than ${limit}`;
}

function rule(issue: Issue, raw: unknown, path: readonly PropertyKey[]): string | null {
  switch (issue.code) {
    case "invalid_type":
      return valueAt(raw, path) === undefined ? `is required and must be ${typeName(issue.expected)}` : `must be ${typeName(issue.expected)}`;
    case "too_big":
    case "too_small":
      return sizeRule(issue);
    case "invalid_value": {
      const expected = issue.values.length === 1 ? listOf(issue.values) : `one of ${listOf(issue.values)}`;
      return valueAt(raw, path) === undefined ? `is required and must be ${expected}` : `must be ${expected}`;
    }
    case "invalid_format":
      return "pattern" in issue && issue.pattern ? `does not have the expected format; it must match ${issue.pattern}` : `must be a valid ${issue.format}`;
    case "not_multiple_of":
      return `must be a multiple of ${String(issue.divisor)}`;
    case "invalid_union": {
      const nested = issue.errors.flat();
      if (nested.length && nested.every((item) => item.code === "invalid_type" || item.code === "invalid_value")) {
        const types = nested.flatMap((item) => (item.code === "invalid_type" ? [item.expected] : []));
        const values = nested.flatMap((item) => (item.code === "invalid_value" ? item.values : [])).filter((value) => !(types.includes("boolean") && (value === "true" || value === "false")));
        const options = [...new Set([...types.map(typeName), ...values.map((value) => JSON.stringify(value))])];
        const expected = options.length < 2 ? (options[0] ?? "valid") : `${options.slice(0, -1).join(", ")} or ${options.at(-1)}`;
        return valueAt(raw, path) === undefined ? `is required and must be ${expected}` : `must be ${expected}`;
      }
      return null;
    }
    default:
      return null;
  }
}

export function inputErrorMessage(issue: Issue | undefined, raw: unknown): string {
  if (!issue) return "The input is not valid.";
  const field = issue.path.map(String).join(".") || "input";
  const text = rule(issue, raw, issue.path);
  if (text) return `${field} ${text}.`;
  const message = issue.message.trim().replace(/\.$/, "");
  return message.startsWith(`${field} `) ? `${message}.` : `${field}: ${message}.`;
}
