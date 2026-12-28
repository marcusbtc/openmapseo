import { EMAIL_CODE_CHECK_ENDPOINT, EMAIL_CODE_SECONDS, EMAIL_CODE_SEND_ENDPOINT, EMAIL_CODE_TRIES } from "@/platform/auth/email-sign-in";

export type SendOutcome = "sent" | "invalid" | "busy" | "failed";
export type CheckOutcome = "signedIn" | "wrong" | "expired" | "exhausted" | "busy" | "failed";

const CHECK_ERRORS: Record<string, CheckOutcome> = { INVALID_OTP: "wrong", OTP_EXPIRED: "expired", TOO_MANY_ATTEMPTS: "exhausted" };

function post(endpoint: string, body: Record<string, string>): Promise<Response> {
  return fetch(endpoint, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
}

export async function requestCode(email: string, locale: string): Promise<SendOutcome> {
  try {
    const response = await post(EMAIL_CODE_SEND_ENDPOINT, { email, locale });
    if (response.ok) return "sent";
    if (response.status === 429) return "busy";
    return response.status === 400 ? "invalid" : "failed";
  } catch {
    return "failed";
  }
}

export async function keepInvite(token: string): Promise<"kept" | "gone" | "failed"> {
  try {
    const response = await post(`/invite/${encodeURIComponent(token)}/keep`, {});
    if (response.ok) return "kept";
    return response.status === 410 ? "gone" : "failed";
  } catch {
    return "failed";
  }
}

export async function checkCode(email: string, otp: string): Promise<CheckOutcome> {
  try {
    const response = await post(EMAIL_CODE_CHECK_ENDPOINT, { email, otp });
    if (response.ok) return "signedIn";
    if (response.status === 429) return "busy";
    const body = (await response.json().catch(() => null)) as { code?: unknown } | null;
    return CHECK_ERRORS[String(body?.code)] ?? "failed";
  } catch {
    return "failed";
  }
}

export function explainWrongCode(code: { wrongTries: number; ageMs: number }): "wrong" | "expired" | "exhausted" {
  if (code.ageMs > EMAIL_CODE_SECONDS * 1000) return "expired";
  return code.wrongTries >= EMAIL_CODE_TRIES ? "exhausted" : "wrong";
}
