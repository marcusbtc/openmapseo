import { ImageResponse } from "next/og";

import { LOGO_COLOR, LOGO_PIN } from "@/ui/app/logo";

const OG_DOT = "#D1E231";
const OG_BACKGROUND = "#FEFFFA";

export const OG_SIZE = { width: 1200, height: 630 };
export const OG_CONTENT_TYPE = "image/png";

export const OG_INK = "#092742";

const TITLE_LIMIT = 54;

export function ogTitle(title: string): { fontSize: number; lineClamp?: number } {
  return title.length > TITLE_LIMIT ? { fontSize: 60, lineClamp: 3 } : { fontSize: 76 };
}

export function ogImage(title: string): ImageResponse {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          gap: 48,
          padding: 72,
          background: OG_BACKGROUND,
          color: OG_INK,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
          <svg width={96} height={96} viewBox="4 3 40 40">
            <path d={LOGO_PIN} fill={LOGO_COLOR} />
            <circle cx="23" cy="18" r="7.7" fill={OG_BACKGROUND} />
            <circle cx="23" cy="18" r="5.1" fill={OG_DOT} />
          </svg>
          <div style={{ display: "flex", fontSize: 60, fontWeight: 600 }}>Open Map SEO</div>
        </div>
        <div style={{ display: "block", maxWidth: 1056, lineHeight: 1.1, letterSpacing: -1.5, ...ogTitle(title) }}>
          {title}
        </div>
      </div>
    ),
    OG_SIZE,
  );
}
