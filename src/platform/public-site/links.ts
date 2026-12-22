import { HAS_PUBLIC_SITE } from "./pages";

const PROJECT_SITE_URL = "https://openmapseo.com";

export function sitePath(path: string): string | null {
  return HAS_PUBLIC_SITE ? path : null;
}

export function docsHref(path: string): string {
  return sitePath(path) ?? `${PROJECT_SITE_URL}${path}`;
}
