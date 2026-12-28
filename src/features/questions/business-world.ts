import type { BusinessWorld } from "@/features/businesses/page-test/sites";
import { db } from "@/platform/db/db";

import type { QuestionsReading } from "./read";

export async function questionsOfBoth({ accountId, main, second }: BusinessWorld): Promise<void> {
  for (const profileId of [main, second]) {
    const reading: QuestionsReading = {
      questions: [{ text: `What is asked about ${profileId}?`, answer: "Bread", source: { domain: "bread.example.com", url: "https://bread.example.com/", title: "Bread" } }],
      searches: ["sourdough starter"],
      answer: null,
      pages: [],
      boxes: { ads: 0, products: 0, places: 0, direct: 0, videos: 0, forums: 0 },
    };
    await db.questionSearch.create({ data: { accountId, profileId, reference: `questions-of-${profileId}`, subject: "bread", subjectKey: "bread", country: "BR", readingJson: JSON.stringify(reading) } });
  }
}
