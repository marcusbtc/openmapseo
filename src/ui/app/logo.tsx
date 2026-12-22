import { useId } from "react";

export const LOGO_COLOR = "#092742";
export const LOGO_DOT_COLOR = "#D1E231";
export const LOGO_PIN = "M24 5a14 14 0 0 0-14 14c0 9.6 14 23 14 23s14-13.4 14-23A14 14 0 0 0 24 5z";

export function Logo({ size = 30, color = "currentColor" }: { size?: number; color?: string }) {
  const maskId = useId();
  return (
    <span className="cx-logo-app">
      <svg width={size} height={size} viewBox="4 3 40 40" aria-hidden="true">
        <defs>
          <mask id={maskId} maskUnits="userSpaceOnUse" x="0" y="0" width="48" height="48">
            <rect width="48" height="48" fill="#fff" />
            <circle cx="23" cy="18" r="7.7" fill="#000" />
            <path d="M27.8 22.8l5.2 5.2" stroke="#000" strokeWidth="3.2" strokeLinecap="round" />
          </mask>
        </defs>
        <path d={LOGO_PIN} fill={color} mask={`url(#${maskId})`} />
        <circle cx="23" cy="18" r="5.1" fill={LOGO_DOT_COLOR} />
      </svg>
      <span className="cx-logo-app-name" style={{ fontSize: Math.round(size * 0.56) }}>
        Open Map SEO
      </span>
    </span>
  );
}
