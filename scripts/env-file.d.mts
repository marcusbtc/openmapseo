export function readEnvFile(file: string): string | null;
export function envValues(text: string): Record<string, string>;
export function withEnvValues(text: string, values: Record<string, string>): string;
export function lineNaming(text: string, name: string): number;
export function replaceEnvFile(file: string, text: string): void;
