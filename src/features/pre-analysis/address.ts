export const PRE_ANALYSIS_PATH = "/app/pre-analysis";
export const SAVED_PARAM = "saved";
export const VIEW_PARAM = "view";
export const CLIENT_VIEW = "client";

export function forView(href: string, clientView: boolean): string {
  return clientView ? `${href}${href.includes("?") ? "&" : "?"}${VIEW_PARAM}=${CLIENT_VIEW}` : href;
}

export function savedHref(id: string): string {
  return `${PRE_ANALYSIS_PATH}?${SAVED_PARAM}=${encodeURIComponent(id)}`;
}

export function savedPdfHref(id: string): string {
  return `${PRE_ANALYSIS_PATH}/${encodeURIComponent(id)}/pdf`;
}
