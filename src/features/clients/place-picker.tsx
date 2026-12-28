"use client";

import { useRouter } from "next/navigation";

import { placeHref } from "./links";
import { useWork } from "@/ui/state/use-work";

export function PlacePicker({ label, open, places }: { label: string; open: string; places: { id: string; text: string }[] }) {
  const router = useRouter();
  const [pending, start] = useWork();
  return (
    <span className="pn-picker">
      <select className="oml-in" aria-label={label} value={open} aria-busy={pending} onChange={(event) => start(() => router.push(placeHref(event.target.value), { scroll: false }))}>
        {places.map((place) => (
          <option key={place.id} value={place.id}>
            {place.text}
          </option>
        ))}
      </select>
    </span>
  );
}
