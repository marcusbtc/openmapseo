"use client";

import { useEffect } from "react";

export function CleanAddress({ params }: { params: readonly string[] }) {
  useEffect(() => {
    const address = new URL(window.location.href);
    const shown = params.filter((param) => address.searchParams.has(param));
    if (!shown.length) return;
    for (const param of shown) address.searchParams.delete(param);
    window.history.replaceState(null, "", address);
  });
  return null;
}
