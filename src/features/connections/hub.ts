import type { AccountFailure } from "@/platform/google-business/locations-api";

export type HubState = "off" | "expired" | "empty" | "ready";

export type HubBusiness = { title: string; inUse: boolean };

export type HubAccount = {
  id: string;
  name: string;
  type: string;
  listed: number;
  inUse: number;
  failed: boolean;
  businesses: HubBusiness[];
  hidden: number;
};

export type HubAccounts = { shown: HubAccount[]; hidden: number };

type ReadAccount = { id: string; name: string; type: string; error: AccountFailure | null };
type ReadLocation = { googleAccount: string; accountName: string; accountType: string; title: string; selected: boolean };

export const MAX_ACCOUNTS = 4;
export const MAX_BUSINESSES = 8;

const byUse = (a: { inUse: number; listed: number; name: string }, b: { inUse: number; listed: number; name: string }) => b.inUse - a.inUse || b.listed - a.listed || a.name.localeCompare(b.name);

export function hubAccounts(accounts: readonly ReadAccount[], locations: readonly ReadLocation[]): HubAccounts {
  const found = new Map<string, { name: string; type: string; failed: boolean; businesses: HubBusiness[] }>();
  for (const { id, name, type, error } of accounts) found.set(id, { name, type, failed: error !== null, businesses: [] });
  for (const location of locations) {
    const account = found.get(location.googleAccount) ?? { name: location.accountName, type: location.accountType, failed: false, businesses: [] };
    account.businesses.push({ title: location.title, inUse: location.selected });
    found.set(location.googleAccount, account);
  }
  const ordered = [...found]
    .map(([id, { businesses, ...account }]) => {
      const sorted = [...businesses].sort((a, b) => Number(b.inUse) - Number(a.inUse) || a.title.localeCompare(b.title));
      const shown = sorted.slice(0, MAX_BUSINESSES);
      return { id, ...account, listed: sorted.length, inUse: sorted.filter((business) => business.inUse).length, businesses: shown, hidden: sorted.length - shown.length };
    })
    .filter((account) => account.listed > 0 || account.failed)
    .sort(byUse);
  return { shown: ordered.slice(0, MAX_ACCOUNTS), hidden: Math.max(0, ordered.length - MAX_ACCOUNTS) };
}

export function hubState(connection: { broken: boolean } | null, listed: number): HubState {
  if (!connection) return "off";
  if (connection.broken) return "expired";
  return listed === 0 ? "empty" : "ready";
}
