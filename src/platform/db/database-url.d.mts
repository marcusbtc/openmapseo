export function databaseUrl(options?: {
  env?: { DATABASE_URL?: string };
  directory?: string;
}): string;

export function sqliteFileFromUrl(url: string): string | null;
export function providerOf(url: string): "postgresql" | "sqlite" | null;
export function schemaProvider(schema: string): "postgresql" | "sqlite" | null;
export function builtProviderMismatch(builtSchema: string, url: string): string | null;
