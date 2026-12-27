import "./hooks.mjs";

const { seedAccount } = await import("./seed");
const { db } = await import("@/platform/db/db");

const EMAIL = "demo@example.com";
const server = `${process.env.EVAL_PUBLIC_URL}/api/account/mcp?tools=best`;

const { accountId, key } = await seedAccount("demo");
const owner = await db.user.findFirstOrThrow({ where: { accountId }, orderBy: { createdAt: "asc" } });
await db.user.update({ where: { id: owner.id }, data: { email: EMAIL } });
await db.accountApiKey.updateMany({ where: { accountId }, data: { name: "Claude Code" } });
await db.$disconnect();

console.log(`
Demo account ready. Everything in it is sample data, and nothing is charged or published for real.

Address of the connector: ${server}
Email to sign in with: ${EMAIL}
The sign-in code appears here a second after you ask for it.

For Claude Code, without signing in:
claude mcp add --transport http openmapseo-demo "${server}" --header "Authorization: Bearer ${key}"
`);
