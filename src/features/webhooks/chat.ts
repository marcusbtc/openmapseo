import type { WebhookEvent } from "./events";

export type ChatMessage = { event: WebhookEvent | "test"; title: string; lines: string[]; link: string | null; linkLabel?: string };

const COLOR: Record<WebhookEvent | "test", number> = {
  "review.new": 0xf2b705,
  "rank.changed": 0x1f6feb,
  "profile.changed": 0xd1242f,
  "run.finished": 0x1a7f37,
  "balance.low": 0xd1242f,
  "post.failed": 0xd1242f,
  test: 0x6e7781,
};

const slackText = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const discordText = (text: string) => text.replace(/@(everyone|here)/g, "@\u200b$1").replace(/<@/g, "<@\u200b");

export function chatBody(kind: "slack" | "discord", message: ChatMessage): unknown {
  const lines = message.lines.map((line) => line.trim()).filter(Boolean).slice(0, 8);
  if (kind === "slack") {
    const link = message.link ? `\n<${message.link}|${slackText(message.linkLabel ?? message.link)}>` : "";
    const text = [`*${slackText(message.title)}*`, ...lines.map(slackText)].join("\n") + link;
    return { text: message.title.slice(0, 300), blocks: [{ type: "section", text: { type: "mrkdwn", text: text.slice(0, 2900) } }] };
  }
  return {
    content: "",
    allowed_mentions: { parse: [] },
    embeds: [{ title: discordText(message.title).slice(0, 256), description: lines.map(discordText).join("\n").slice(0, 4000), color: COLOR[message.event], ...(message.link ? { url: message.link } : {}) }],
  };
}
