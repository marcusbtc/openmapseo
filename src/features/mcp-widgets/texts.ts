import { LOCALES, type Locale } from "@/platform/i18n/locale";
import { messagesOf } from "@/platform/i18n/translator";

import type { Widget } from "./widgets";

const NAMESPACE = "chatWidgets";

type Node = string | { [key: string]: Node };
export type WidgetTexts = Record<string, string>;

function at(locale: Locale, path: string): Node {
  const found = path.split(".").reduce<Node | undefined>((node, key) => (typeof node === "object" ? node[key] : undefined), messagesOf(locale) as Node);
  if (found === undefined) throw new Error(`No message at ${path} for ${locale}`);
  return found;
}

function text(locale: Locale, path: string): string {
  const found = at(locale, path);
  if (typeof found !== "string") throw new Error(`The message at ${path} is not a text`);
  return found;
}

function own(locale: Locale, group: string): WidgetTexts {
  const path = `${NAMESPACE}.${group}`;
  return Object.fromEntries(Object.keys(at(locale, path)).map((key) => [key, text(locale, `${path}.${key}`)]));
}

export function widgetTexts(widget: Widget): Record<Locale, WidgetTexts> {
  const textsIn = (locale: Locale): WidgetTexts => ({
    ...own(locale, "common"),
    ...own(locale, widget.name),
    ...Object.fromEntries(Object.entries(widget.sharedTexts).map(([key, path]) => [key, text(locale, path)])),
  });
  return Object.fromEntries(LOCALES.map((locale) => [locale, textsIn(locale)])) as Record<Locale, WidgetTexts>;
}
