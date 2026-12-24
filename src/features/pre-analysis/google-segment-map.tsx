import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { BusinessPin } from "@/features/grid/plan/business-pin";
import { loadGoogleMaps, onKeyRefused, type GoogleMaps, type GoogleOverlay } from "@/features/pre-analysis/google-maps";
import type { SegmentPlace } from "@/features/pre-analysis/segment-view";

const MAP_PADDING = 36;

const OPTIONS = {
  backgroundColor: "transparent",
  clickableIcons: false,
  gestureHandling: "cooperative",
  mapTypeControl: false,
  streetViewControl: false,
  fullscreenControl: false,
};

function drawPlaces(maps: GoogleMaps, frame: HTMLElement, layer: HTMLElement, places: SegmentPlace[]): GoogleOverlay {
  const own = places.find((place) => place.own) ?? places[0];
  const map = new maps.Map(frame, { ...OPTIONS, center: { lat: own.latitude, lng: own.longitude }, zoom: 15 });
  const bounds = new maps.LatLngBounds();
  for (const place of places) bounds.extend({ lat: place.latitude, lng: place.longitude });
  map.fitBounds(bounds, MAP_PADDING);
  const overlay = new maps.OverlayView();
  overlay.onAdd = () => overlay.getPanes()?.overlayMouseTarget.append(layer);
  overlay.onRemove = () => layer.remove();
  overlay.draw = () => {
    const projection = overlay.getProjection();
    layer.querySelectorAll<HTMLElement>("[data-place]").forEach((mark) => {
      const place = places[Number(mark.dataset.place)];
      const at = place ? projection?.fromLatLngToDivPixel(new maps.LatLng(place.latitude, place.longitude)) : null;
      if (at) Object.assign(mark.style, { left: `${at.x}px`, top: `${at.y}px` });
    });
  };
  overlay.setMap(map);
  return overlay;
}

export function GoogleSegmentMap({ mapsKey, language, places, label, ownLabel, onFail }: {
  mapsKey: string;
  language: string;
  places: SegmentPlace[];
  label: string;
  ownLabel: string;
  onFail: () => void;
}) {
  const frame = useRef<HTMLDivElement>(null);
  const [layer] = useState(() => document.createElement("div"));

  useEffect(() => {
    let overlay: GoogleOverlay | null = null;
    let gone = false;
    const forget = onKeyRefused(onFail);
    loadGoogleMaps(mapsKey, language).then(
      (maps) => {
        if (!gone && frame.current) overlay = drawPlaces(maps, frame.current, layer, places);
      },
      () => {
        if (!gone) onFail();
      },
    );
    return () => {
      gone = true;
      forget();
      overlay?.setMap(null);
    };
  }, [mapsKey, language, places, layer, onFail]);

  return (
    <>
      <div ref={frame} className="gr-map cx-pre-google" role="group" aria-label={label} />
      {createPortal(
        places.map((place, index) =>
          place.own ? (
            <span key={index} data-place={index} className="gr-plan-pin" role="img" aria-label={`${ownLabel}: ${place.name}`} title={place.name}>
              <BusinessPin />
            </span>
          ) : (
            <span key={index} data-place={index} className="cx-pre-mark">
              <span className="cx-pre-heat" aria-hidden="true" />
              <span className="cx-pre-place" role="img" aria-label={place.name} title={place.name} />
            </span>
          ),
        ),
        layer,
      )}
    </>
  );
}
