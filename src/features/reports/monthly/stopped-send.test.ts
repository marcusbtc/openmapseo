import "@/features/businesses/action-test/setup";

import assert from "node:assert/strict";
import { after, beforeEach, describe, it } from "node:test";

import { removeTestDatabase } from "@/features/businesses/action-test/setup";

process.env.RESEND_API_KEY = "re_test";

const { db } = await import("@/platform/db/db");
const { runScheduled } = await import("./monthly-store");
const { refusedEmails } = await import("./refused-emails");

const DUE = new Date("2027-03-01T12:00:00Z");
const minutes = (n: number) => new Date(DUE.getTime() + n * 60_000);
let emails: string[] = [];
let answer: (to: string) => Promise<Response>;

globalThis.fetch = async (_input, init) => {
  const to = String([JSON.parse(String(init?.body)).to].flat()[0]);
  emails.push(to);
  return answer(to);
};

async function scheduled(addresses: string) {
  const { id: accountId } = await db.account.create({ data: { name: "Agency" } });
  const { id: profileId } = await db.googleProfile.create({ data: { accountId, name: "Bakery", source: "manual" } });
  await db.reportSchedule.create({ data: { accountId, profileId, emails: addresses, day: 1, language: "en", active: true, nextAt: DUE } });
  return { accountId, schedule: () => db.reportSchedule.findFirstOrThrow({ where: { accountId } }) };
}

beforeEach(async () => {
  emails = [];
  answer = async () => Response.json({ id: "1" });
  await db.reportSchedule.deleteMany({});
});

after(async () => {
  await db.$disconnect();
  removeTestDatabase();
});

describe("a monthly report", () => {
  it("goes out an hour later when the app stopped before the send", async () => {
    const { schedule } = await scheduled("ana@example.com");
    let started = () => {};
    const sending = new Promise<void>((resolve) => void (started = resolve));
    answer = () => {
      started();
      return new Promise(() => {});
    };
    void runScheduled(DUE);
    await sending;
    emails = [];
    answer = async () => Response.json({ id: "1" });
    assert.deepEqual(await runScheduled(minutes(59)), []);
    assert.deepEqual((await runScheduled(minutes(60))).map(({ period, state }) => [period, state]), [["2027-02", "enviado"]]);
    assert.deepEqual(await runScheduled(minutes(120)), []);
    assert.deepEqual(emails, ["ana@example.com"]);
    const { nextAt, claimedUntil } = await schedule();
    assert.deepEqual([nextAt.toISOString(), claimedUntil], ["2027-04-01T12:00:00.000Z", null]);
  });

  it("tries a failed send again in the next run, for 7 days", async () => {
    const { schedule } = await scheduled("ana@example.com");
    answer = async () => Response.json({ message: "down" }, { status: 500 });
    assert.equal((await runScheduled(DUE))[0].state, "falhou");
    assert.equal((await runScheduled(minutes(60)))[0].state, "falhou");
    assert.equal((await schedule()).nextAt.toISOString(), DUE.toISOString());
    assert.equal((await runScheduled(minutes(8 * 1440)))[0].state, "falhou");
    assert.equal((await schedule()).nextAt.toISOString(), "2027-04-01T12:00:00.000Z");
  });

  it("names the address that was refused when the others got it", async () => {
    const { accountId } = await scheduled("ana@example.com,ben@example.com");
    answer = async (to) => (to === "ben@example.com" ? Response.json({ message: "rejected" }, { status: 500 }) : Response.json({ id: "1" }));
    await runScheduled(DUE);
    const report = await db.clientReport.findFirstOrThrow({ where: { accountId } });
    assert.deepEqual([report.sentTo, refusedEmails(report.sendError ?? "")], ["ana@example.com", "ben@example.com"]);
    assert.equal(refusedEmails("http 500"), null);
  });
});
