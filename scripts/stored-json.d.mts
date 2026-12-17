export type StoredJsonMigration = { table: string; column: string; change: (value: unknown) => unknown };
export function renameKeys(value: unknown, names: Record<string, string>): unknown;
export function eachItem(change: (item: unknown) => unknown): (value: unknown) => unknown;
export function reshape(names: Record<string, string>, children?: Record<string, (value: unknown) => unknown>): (value: unknown) => unknown;
export const STORED_JSON: StoredJsonMigration[];
export const STORED_JSON_SIGNATURE: string;
export function rewrite(text: string, change: (value: unknown) => unknown): string | null;
export function migrateStoredJson(input: { url: string; migrations?: StoredJsonMigration[] }): Promise<number>;
