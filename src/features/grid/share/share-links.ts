import { isShareToken, newShareToken } from "@/features/reports/shared-report/share-token";

export type ShareRepo = {
  tokenOf: (accountId: string, gridId: string) => Promise<{ token: string | null } | null>;
  store: (accountId: string, gridId: string, token: string | null) => Promise<void>;
  gridIdOf: (token: string) => Promise<string | null>;
};

export async function createShare(repo: ShareRepo, accountId: string, gridId: string, mint: () => string = newShareToken): Promise<string | null> {
  const current = await repo.tokenOf(accountId, gridId);
  if (!current) return null;
  if (current.token) return current.token;
  const token = mint();
  await repo.store(accountId, gridId, token);
  return token;
}

export async function revokeShare(repo: ShareRepo, accountId: string, gridId: string): Promise<boolean> {
  const current = await repo.tokenOf(accountId, gridId);
  if (!current) return false;
  if (current.token) await repo.store(accountId, gridId, null);
  return true;
}

export async function resolveShare(repo: ShareRepo, token: unknown): Promise<string | null> {
  if (!isShareToken(token)) return null;
  return repo.gridIdOf(token);
}

export function gridLinks(base: string, token: string) {
  const page = `${base}/grid/${encodeURIComponent(token)}`;
  return { page, pdf: `${page}/pdf` };
}

export function ownerPdfPath(gridId: string): string {
  return `/app/grid/${encodeURIComponent(gridId)}/pdf`;
}
