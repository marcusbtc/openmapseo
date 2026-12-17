import type { LeadBusiness } from "./types";

const COLUMNS = ["Name", "Category", "Address", "Phone", "Website", "Rating", "Reviews", "Claimed", "Place ID", "Google Maps"] as const;

function cell(value: string): string {
  const phone = /^\+[\d\s().-]+$/.test(value);
  const safe = !phone && /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replaceAll('"', '""')}"`;
}

export function paraCsv(items: readonly LeadBusiness[]): string {
  const rows = items.map((n) =>
    [
      n.name,
      n.category,
      n.address,
      n.phone,
      n.site,
      n.rating === null ? "" : n.rating.toFixed(1),
      String(n.reviewCount),
      n.claimed === null ? "" : n.claimed ? "yes" : "no",
      n.placeId ?? "",
      n.mapsLink,
    ]
      .map(cell)
      .join(","),
  );
  return `﻿${[COLUMNS.map(cell).join(","), ...rows].join("\r\n")}\r\n`;
}
