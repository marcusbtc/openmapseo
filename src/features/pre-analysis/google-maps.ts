type LatLng = { lat: number; lng: number };
type Pixel = { x: number; y: number };

export type GoogleBounds = { extend(point: LatLng): GoogleBounds };
export type GoogleMapHandle = { fitBounds(bounds: GoogleBounds, padding?: number): void };

export type GoogleOverlay = {
  onAdd: () => void;
  draw: () => void;
  onRemove: () => void;
  setMap(map: GoogleMapHandle | null): void;
  getPanes(): { overlayMouseTarget: HTMLElement } | null;
  getProjection(): { fromLatLngToDivPixel(point: unknown): Pixel | null } | undefined;
};

export type GoogleMaps = {
  importLibrary(name: string): Promise<unknown>;
  Map: new (element: HTMLElement, options: Record<string, unknown>) => GoogleMapHandle;
  LatLng: new (lat: number, lng: number) => unknown;
  LatLngBounds: new () => GoogleBounds;
  OverlayView: new () => GoogleOverlay;
};

type MapsWindow = Window & {
  google?: { maps?: GoogleMaps };
  gm_authFailure?: () => void;
  openmapseoMapsReady?: () => void;
};

export type GoogleMapAccess = { key: string; language: string };

const LOAD_TIMEOUT_MS = 15_000;

let loading: Promise<GoogleMaps> | null = null;
let refused = false;
const refusals = new Set<() => void>();

export function googleMapsUrl(key: string, language: string): string {
  const query = new URLSearchParams({ key, language, v: "weekly", loading: "async", callback: "openmapseoMapsReady" });
  return `https://maps.googleapis.com/maps/api/js?${query}`;
}

export function onKeyRefused(listener: () => void): () => void {
  if (refused) listener();
  refusals.add(listener);
  return () => refusals.delete(listener);
}

export function loadGoogleMaps(key: string, language: string): Promise<GoogleMaps> {
  loading ??= new Promise<GoogleMaps>((resolve, reject) => {
    const page = window as MapsWindow;
    const fail = () => reject(new Error("google maps did not load"));
    const timer = window.setTimeout(fail, LOAD_TIMEOUT_MS);
    page.gm_authFailure = () => {
      refused = true;
      for (const listener of refusals) listener();
    };
    page.openmapseoMapsReady = () => {
      window.clearTimeout(timer);
      const maps = page.google?.maps;
      if (!maps) return fail();
      Promise.all([maps.importLibrary("core"), maps.importLibrary("maps")]).then(() => resolve(maps), fail);
    };
    const script = document.createElement("script");
    script.src = googleMapsUrl(key, language);
    script.async = true;
    script.onerror = fail;
    document.head.append(script);
  });
  return loading;
}
