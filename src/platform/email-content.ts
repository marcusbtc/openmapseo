export type EmailContent = { subject: string; html: string; text: string };

export type EmailBlock = string | { link: string } | { code: string };

const escapes: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const entities: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&nbsp;": " " };

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (character) => escapes[character]);
}

function blockHtml(block: EmailBlock): string {
  if (typeof block === "string") return `<p>${escapeHtml(block).replace(/\n/g, "<br>")}</p>`;
  if ("code" in block) return `<p style="font:600 30px/1.3 ui-monospace,Menlo,Consolas,monospace;letter-spacing:6px;margin:24px 0">${escapeHtml(block.code)}</p>`;
  return `<p><a href="${escapeHtml(block.link)}">${escapeHtml(block.link)}</a></p>`;
}

function blockText(block: EmailBlock): string {
  if (typeof block === "string") return block;
  return "code" in block ? block.code : block.link;
}

export function composeEmail(subject: string, blocks: EmailBlock[]): EmailContent {
  return { subject, html: blocks.map(blockHtml).join(""), text: blocks.map(blockText).join("\n\n") };
}

export function htmlToText(html: string): string {
  return html
    .replace(/<a\b[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, (_, href: string, label: string) => {
      const plain = label.replace(/<[^>]+>/g, "").trim();
      return !plain || plain === href ? href : `${plain} (${href})`;
    })
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|h[1-6]|li|tr|table)>/gi, "\n\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (entity) => entities[entity])
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
