const REFUSED_STATUSES = new Set([401, 403, 407, 429, 451]);

const CHALLENGE_TITLE =
  /<title\b[^>]*>\s*(just a moment|attention required|access denied|checking your browser|security check|one more step|ddos protection|are you a robot|verify you are human|bot verification|human verification)/i;

const CHALLENGE_MARKERS = /\/cdn-cgi\/challenge-platform\/h\/|cf-chl-|cf_chl_|id=["']challenge-(form|running|stage)["']|captcha/i;

const HEAD_BYTES = 20_000;

export function challengeTitle(html: string): boolean {
  return CHALLENGE_TITLE.test(html.slice(0, HEAD_BYTES));
}

export function refusedPage(status: number, html: string): boolean {
  if (REFUSED_STATUSES.has(status)) return true;
  if (challengeTitle(html)) return true;
  if (status >= 200 && status < 300) return false;
  return CHALLENGE_MARKERS.test(html);
}
