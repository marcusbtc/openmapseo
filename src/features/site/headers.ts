export const BASE_POLICY = "frame-ancestors 'none'; base-uri 'self'; object-src 'none'";

export const SECURITY_HEADERS = [
  { key: "Content-Security-Policy", value: BASE_POLICY },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
  { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
] as const;
