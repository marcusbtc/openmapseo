import { englishTranslator, type Translate } from "./translator";

export type Values = Record<string, string | number>;

export class TranslatableError extends Error {
  readonly ns: string;
  readonly key: string;
  readonly valores: Values;
  readonly prefix: string;
  readonly suffix: string;

  constructor(ns: string, key: string, values: Values = {}, prefix = "", suffix = "") {
    super(`${prefix}${englishTranslator(ns)(key, values)}${suffix}`);
    this.name = "TranslatableError";
    this.ns = ns;
    this.key = key;
    this.valores = values;
    this.prefix = prefix;
    this.suffix = suffix;
  }

  translated(t: Translate): string {
    return `${this.prefix}${t(this.key, this.valores)}${this.suffix}`;
  }
}
