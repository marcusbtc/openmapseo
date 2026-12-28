export type EmailContent = { subject: string; html: string; text: string };

export type EmailBlock = string | { link: string; label: string } | { code: string } | { lines: string[] };

const escapes: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const entities: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&nbsp;": " " };

export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (character) => escapes[character]);
}

export function emailButton(link: string, label: string): string {
  return `<p style="margin:24px 0"><a href="${escapeHtml(link)}" style="display:inline-block;padding:13px 24px;border-radius:999px;background:#092742;color:#FEFFFA;font-weight:600;text-decoration:none">${escapeHtml(label)}</a></p>`;
}

export function emailTitle(title: string): string {
  return `<h1 style="margin:0 0 12px;font-size:22px;line-height:1.3;letter-spacing:-0.02em">${escapeHtml(title)}</h1>`;
}

function blockHtml(block: EmailBlock): string {
  if (typeof block === "string") return `<p style="margin:0 0 16px">${escapeHtml(block)}</p>`;
  if ("code" in block) return `<p style="margin:24px 0;padding:20px 12px 20px 20px;border-radius:16px;background:#F1F3EE;text-align:center;font:600 34px/1.2 ui-monospace,Menlo,Consolas,monospace;letter-spacing:8px">${escapeHtml(block.code)}</p>`;
  if ("lines" in block) return `<p style="margin:24px 0;padding:16px 20px;border-radius:16px;background:#F1F3EE;font-size:15px;line-height:1.8;overflow-wrap:anywhere">${block.lines.map(escapeHtml).join("<br>")}</p>`;
  return emailButton(block.link, block.label);
}

function blockText(block: EmailBlock): string {
  if (typeof block === "string") return block;
  if ("code" in block) return block.code;
  return "lines" in block ? block.lines.join("\n") : `${block.label}: ${block.link}`;
}

export function composeEmail(subject: string, blocks: EmailBlock[]): EmailContent {
  return { subject, html: emailTitle(subject) + blocks.map(blockHtml).join(""), text: blocks.map(blockText).join("\n\n") };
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
