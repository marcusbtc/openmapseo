import type { AbstractIntlMessages } from "next-intl";

function isMessages(value: unknown): value is AbstractIntlMessages {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  return Object.values(value).every((item) => typeof item === "string" || isMessages(item));
}

export function mergeMessages(base: AbstractIntlMessages, extra: AbstractIntlMessages): AbstractIntlMessages {
  const output: AbstractIntlMessages = { ...base };
  for (const [key, value] of Object.entries(extra)) {
    const previous = output[key];
    if (isMessages(previous) && isMessages(value)) output[key] = mergeMessages(previous, value);
    else if (typeof value === "string" || isMessages(value)) output[key] = value;
  }
  return output;
}
