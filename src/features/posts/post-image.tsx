"use client";

import { ImageOff } from "lucide-react";
import { useState } from "react";

export function PostImage({ src, alt, aviso }: { src: string | null; alt: string; aviso: string }) {
  const [broken, setBroken] = useState(false);
  if (!src || broken) {
    return (
      <div className="cx-post-img cx-post-img--none" role="img" aria-label={aviso} data-post-no-image="">
        <ImageOff aria-hidden="true" size={22} />
        <span>{aviso}</span>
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
