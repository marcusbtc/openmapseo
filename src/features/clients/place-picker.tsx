"use client";

import { ChevronDown } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";

import { placeHref } from "./links";

export function PlacePicker({ label, open, places }: { label: string; open: string; places: { id: string; text: string }[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <span className="pn-picker">
      <select className="oml-in" aria-label={label} value={open} aria-busy={pending} onChange={(event) => start(() => router.push(placeHref(event.target.value), { scroll: false }))}>
        {places.map((place) => (
          <option key={place.id} value={place.id}>
            {place.text}
          </option>
        ))}
      </select>
      <ChevronDown size={16} strokeWidth={1.75} aria-hidden="true" />
    </span>
  );
}
