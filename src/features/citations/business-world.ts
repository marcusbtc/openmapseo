import type { BusinessWorld } from "@/features/businesses/page-test/sites";
import { db } from "@/platform/db/db";

import type { CheckOutcome } from "./check";

export async function citationsOfBoth({ accountId, main, second }: BusinessWorld): Promise<void> {
  for (const profileId of [main, second]) {
    const profile = await db.googleProfile.update({ where: { id: profileId }, data: { address: `Street of ${profileId}`, phone: "+595 21 555 000" } });
    const outcome: CheckOutcome = {
      country: "PY",
      nap: { name: profile.name, address: profile.address, phone: profile.phone, city: profile.city },
      citations: [{ directory: "yelp", directoryName: "Yelp", url: `https://www.yelp.com/biz/${profileId}`, title: `Listing of ${profileId}`, name: true, phone: "confere", address: "confere", source: "pagina", state: "consistente" }],
      missing: [],
      totalDirectories: 12,
      consistency: 100,
    };
    await db.citationCheck.create({ data: { accountId, profileId, reference: `citations-of-${profileId}`, found: 1, mismatched: 0, consistency: 100, resultJson: JSON.stringify(outcome) } });
    await db.citationListing.create({
      data: { accountId, profileId, directory: `custom:${Buffer.from(profileId).toString("hex").slice(-12)}`, customName: `Own directory of ${profileId}`, customUrl: "https://directory.example.com", status: "todo", notes: `Listing note of ${profileId}` },
    });
  }
}
