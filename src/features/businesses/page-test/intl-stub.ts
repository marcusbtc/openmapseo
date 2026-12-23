import { readFileSync } from "node:fs";
import { createFormatter, createTranslator, type Messages } from "next-intl";

export const messages = JSON.parse(readFileSync(new URL("../../../../messages/en.json", import.meta.url), "utf8")) as Messages;

export async function getTranslations(namespace?: string | { namespace?: string }) {
  const name = typeof namespace === "string" ? namespace : namespace?.namespace;
  return createTranslator({ locale: "en", messages, timeZone: "UTC", namespace: name as never });
}

export async function getLocale() {
  return "en";
}

export async function getMessages() {
  return messages;
}

export async function getTimeZone() {
  return "UTC";
}

export async function getNow() {
  return new Date();
}

export async function getFormatter() {
  return createFormatter({ locale: "en", timeZone: "UTC" });
}

export function getRequestConfig<T>(config: T): T {
  return config;
}
