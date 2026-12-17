export const CHOSEN_PACK_COOKIE = "oms_chosen_pack";

export const CHOSEN_PACK_SECONDS = 60 * 60 * 24;

export const SIGNUP_PATH = "/signup";

export function chosenPackParam(value: string | null | undefined): string | null {
  return value && /^[a-z0-9_]{1,64}$/.test(value) ? value : null;
}

export function signupHref(packId: string): string {
  return `${SIGNUP_PATH}?pack=${encodeURIComponent(packId)}`;
}
