export function parseAdjustArgs(argv: string[]): { email: string; credits: number; reason: string };
export function adjustCredits(input: { email: string; credits: number; reason: string; url: string }): Promise<{ credited: number; balance: number }>;
