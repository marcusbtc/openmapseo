import type { BusinessWorld } from "@/features/businesses/page-test/sites";
import { db } from "@/platform/db/db";

import type { AiReading } from "./read";
import { saveAiSchedule } from "./schedule-store";

export async function aiChecksOfBoth({ accountId, main, second }: BusinessWorld): Promise<void> {
  for (const profileId of [main, second]) {
    const query = `Tracked question of ${profileId}`;
    const reading: AiReading = { hasAnswer: true, text: `Answer about ${profileId}`, sources: [{ domain: "guide.example.com", url: "https://guide.example.com/a", title: `Source of ${profileId}` }], others: [], cited: true, siteIsSource: false };
    await db.aiOverviewCheck.create({ data: { accountId, profileId, round: `ai-round-${profileId}`, query, engine: "google", country: "BR", status: "ok", hasAnswer: true, cited: true, resultJson: JSON.stringify(reading) } });
    await saveAiSchedule(accountId, profileId, { searches: [query], engines: ["google"], country: "BR", schedule: { frequency: "weekly", weekday: 1, hour: 9, timeZone: "America/Sao_Paulo" } });
    await db.aiPromptSet.upsert({
      where: { accountId_profileId: { accountId, profileId } },
      create: { accountId, profileId, promptsJson: JSON.stringify([`Saved prompt of ${profileId}`]) },
      update: { promptsJson: JSON.stringify([`Saved prompt of ${profileId}`]) },
    });
  }
}

export async function addAiGridRun(accountId: string, profileId: string, name = "latest"): Promise<string> {
  const run = await db.aiGridRun.create({
    data: {
      accountId,
      profileId,
      reference: `ai-grid-${name}-${profileId}`,
      prompt: `Grid prompt of ${profileId}`,
      enginesJson: JSON.stringify(["google"]),
      country: "BR",
      size: 3,
      spacingMeters: 1000,
      centerLatitude: -25.28,
      centerLongitude: -57.63,
      cellsJson: JSON.stringify([{ row: 0, column: 0, latitude: -25.28, longitude: -57.63, engine: "google", ok: true, hasAnswer: true, cited: true, position: 1, sentence: `Grid answer of ${profileId}` }]),
      answers: 1,
      failed: 0,
      mentioned: 1,
      saiv: 100,
    },
  });
  return run.id;
}

export async function aiGridsOfBoth(world: BusinessWorld): Promise<void> {
  await aiChecksOfBoth(world);
  for (const profileId of [world.main, world.second]) await addAiGridRun(world.accountId, profileId);
}
