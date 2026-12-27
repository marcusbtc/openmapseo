"use client";

import { useEffect, useRef, useState, type ComponentProps } from "react";

import Link from "@/ui/app/link";

const SURE_AFTER_MS = 65;

export function MenuLink(props: Omit<ComponentProps<typeof Link>, "prefetch">) {
  const [likely, setLikely] = useState(false);
  const waiting = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(waiting.current), []);

  function consider() {
    clearTimeout(waiting.current);
    waiting.current = setTimeout(() => setLikely(true), SURE_AFTER_MS);
  }

  function forget() {
    clearTimeout(waiting.current);
    setLikely(false);
  }

  return <Link {...props} prefetch={likely ? true : undefined} onPointerEnter={consider} onPointerLeave={forget} onPointerDown={() => setLikely(true)} onFocus={consider} onBlur={forget} />;
}
