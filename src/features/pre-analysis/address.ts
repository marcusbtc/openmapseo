export const PRE_ANALYSIS_PATH = "/app/pre-analysis";
export const SAVED_PARAM = "saved";

export function savedHref(id: string): string {
  return `${PRE_ANALYSIS_PATH}?${SAVED_PARAM}=${encodeURIComponent(id)}`;
}

export function savedPdfHref(id: string, hideOpenItems: boolean): string {
  return `${PRE_ANALYSIS_PATH}/${encodeURIComponent(id)}/pdf${hideOpenItems ? "?open=hide" : ""}`;
}
