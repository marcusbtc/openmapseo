import { domainOf, giveSites, type BusinessWorld } from "@/features/businesses/page-test/sites";
import { db } from "@/platform/db/db";

export async function rankingsOfBoth({ accountId, main, second }: BusinessWorld): Promise<void> {
  await giveSites({ main, second });
  for (const profileId of [main, second]) {
    await db.organicRank.create({
      data: {
        accountId,
        profileId,
        round: `round-${profileId}`,
        keyword: `ranked keyword of ${profileId}`,
        country: "BR",
        device: "desktop",
        domain: domainOf(profileId),
        status: "ok",
        position: 4,
        url: `https://${domainOf(profileId)}/bread`,
        extraJson: JSON.stringify({ title: `Ranked page of ${profileId}`, ahead: [] }),
      },
    });
  }
}
