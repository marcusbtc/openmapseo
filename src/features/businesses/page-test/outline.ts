const NOT_READ_ALOUD = /<!--[\s\S]*?-->|<script[\s\S]*?<\/script>|<svg[\s\S]*?<\/svg>|<([a-z]+)[^>]* aria-hidden="true"[^>]*>[\s\S]*?<\/\1>/g;
const LOOKS = / (?:class|style|type|action|width|height|alt|loading|decoding|referrerPolicy|rel|target)="[^"]*"/g;
const CARRIES_NOTHING = /<\/[^>]+>|<\w+>/g;

export function outlineOf(html: string): string {
  return html
    .replace(NOT_READ_ALOUD, "")
    .replace(LOOKS, "")
    .replace(CARRIES_NOTHING, "|")
    .split(/(?=<)/)
    .map((line) => line.split("|").map((text) => text.replace(/\s+/g, " ").trim()).filter(Boolean).join(" | "))
    .filter(Boolean)
    .join("\n");
}
