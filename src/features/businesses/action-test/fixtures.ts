import { db } from "@/platform/db/db";

import { signInAs } from "./session-stub";

let serial = 0;

export type TwoBusinesses = { accountId: string; main: string; second: string; foreign: string; userId: string };

export async function twoBusinesses(role = "dono", allowed: "all" | "second" = "all"): Promise<TwoBusinesses> {
  serial += 1;
  const [account, other] = await Promise.all([db.account.create({ data: { name: `Agency ${serial}` } }), db.account.create({ data: { name: `Other ${serial}` } })]);
  const add = (accountId: string, name: string, favorite = false) => db.googleProfile.create({ data: { accountId, name, city: "Asunción", source: "busca", favorite, site: `https://${name.toLowerCase().replace(/\W+/g, "")}.example.com` } });
  const main = await add(account.id, `Main bakery ${serial}`, true);
  const second = await add(account.id, `Second bakery ${serial}`);
  const foreign = await add(other.id, `Foreign bakery ${serial}`);
  const user = await db.user.create({ data: { accountId: account.id, name: "Ada", email: `ada-${serial}@example.com`, passwordHash: "x", role } });
  if (allowed === "second") await db.profileAccess.create({ data: { userId: user.id, profileId: second.id } });
  signInAs({ id: user.id, name: "Ada", email: user.email, accountId: account.id });
  return { accountId: account.id, main: main.id, second: second.id, foreign: foreign.id, userId: user.id };
}

export const refused = (key: string) => (error: unknown) => (error as { chave?: string }).chave === key;
