import { BASE_POLICY } from "@/features/site/headers";
import { SITE_INLINE_SCRIPTS } from "@/platform/public-site/inline-scripts";

const POLICY_HEADER = "Content-Security-Policy";
const REPORT_HEADER = "Content-Security-Policy-Report-Only";
const GOOGLE_MAPS_HOSTS = ["https://maps.googleapis.com", "https://maps.gstatic.com"];
const SCRIPT_HOST = /^https?:\/\/(?:\*\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)*(?::\d+)?(?:\/[\w./-]*)?$/i;

export type ScriptPolicy = { page: string; onlyReports: boolean };

function newNonce(): string {
  return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))));
}

function ownerHosts(value: string | undefined): string[] {
  return (value ?? "").split(/[\s,]+/).filter((host) => SCRIPT_HOST.test(host));
}

export function scriptPolicy(nonce = newNonce()): ScriptPolicy {
  const scripts = [
    "'self'",
    `'nonce-${nonce}'`,
    ...SITE_INLINE_SCRIPTS.map((hash) => `'${hash}'`),
    ...(process.env.GOOGLE_MAPS_BROWSER_KEY?.trim() ? GOOGLE_MAPS_HOSTS : []),
    ...ownerHosts(process.env.SCRIPT_HOSTS),
    ...(process.env.NODE_ENV === "development" ? ["'unsafe-eval'"] : []),
  ];
  return {
    page: `${BASE_POLICY}; script-src ${scripts.join(" ")}; worker-src 'self' blob:`,
    onlyReports: process.env.SCRIPT_POLICY?.trim() === "report-only",
  };
}

export function tellPage(headers: Headers, policy: ScriptPolicy) {
  headers.delete(REPORT_HEADER);
  headers.set(POLICY_HEADER, policy.page);
}

export function tellBrowser(headers: Headers, policy: ScriptPolicy) {
  headers.set(POLICY_HEADER, policy.onlyReports ? BASE_POLICY : policy.page);
  if (policy.onlyReports) headers.set(REPORT_HEADER, policy.page);
}
