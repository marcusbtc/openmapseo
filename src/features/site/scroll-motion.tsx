"use client";

import { useEffect } from "react";

const SCROLLED_AFTER = 12;

function trackScroll(): () => void {
  const root = document.documentElement;
  let frame = 0;
  const update = () => {
    frame = 0;
    root.dataset.scrolled = window.scrollY > SCROLLED_AFTER ? "true" : "false";
  };
  const onScroll = () => {
    if (!frame) frame = window.requestAnimationFrame(update);
  };
  update();
  window.addEventListener("scroll", onScroll, { passive: true });
  return () => {
    window.removeEventListener("scroll", onScroll);
    if (frame) window.cancelAnimationFrame(frame);
    delete root.dataset.scrolled;
  };
}

function revealBands(): () => void {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return () => {};
  const below = [...document.querySelectorAll<HTMLElement>(".showcase .band:not(.band-first)")].filter(
    (band) => band.getBoundingClientRect().top > window.innerHeight,
  );
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        (entry.target as HTMLElement).dataset.reveal = "shown";
        observer.unobserve(entry.target);
      }
    },
    { rootMargin: "0px 0px -12% 0px" },
  );
  for (const band of below) {
    band.dataset.reveal = "waiting";
    observer.observe(band);
  }
  return () => {
    observer.disconnect();
    for (const band of below) delete band.dataset.reveal;
  };
}

export function ScrollMotion() {
  useEffect(() => {
    const stopScroll = trackScroll();
    const stopReveal = revealBands();
    return () => {
      stopScroll();
      stopReveal();
    };
  }, []);
  return null;
}
