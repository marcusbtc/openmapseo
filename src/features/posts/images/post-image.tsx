"use client";

import { ImageOff } from "lucide-react";
import { useState } from "react";

export function PostImage({ src, alt, aviso: notice }: { src: string | null; alt: string; aviso: string }) {
  const [broken, setBroken] = useState(false);
  if (!src || broken) {
    return (
      <div className="cx-post-img cx-post-img--none" role="img" aria-label={notice} data-post-no-image="">
        <ImageOff aria-hidden="true" size={22} />
        <span>{notice}</span>
      </div>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      className="cx-post-img"
      src={src}
      alt={alt}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setBroken(true)}
      ref={(el) => {
        if (el?.complete && el.naturalWidth === 0) setBroken(true);
      }}
    />
  );
}
