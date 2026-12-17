export function databaseUrl(options?: {
  env?: { DATABASE_URL?: string };
  directory?: string;
}): string;

export function sqliteFileFromUrl(url: string): string | null;
