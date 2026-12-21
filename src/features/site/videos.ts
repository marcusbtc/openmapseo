import { LOCALES, type Locale } from "@/platform/i18n/locale";

import { canonico } from "./public";
import type { FeatureSlug } from "./resources";

export const VIDEO_IDS = ["demo", "grid", "health", "reviews", "leads"] as const;

export type VideoId = (typeof VIDEO_IDS)[number];

export const VIDEO_SECONDS: Record<VideoId, number> = {
  demo: 75,
  grid: 22,
  health: 20,
  reviews: 23.5,
  leads: 24.5,
};

export const VIDEO_WIDTH = 1920;
export const VIDEO_HEIGHT = 1080;
export const VIDEO_UPLOAD_DATE = "2026-12-17";
export const VIDEO_FINGERPRINT = "97b1e7078f72";

const FEATURE_VIDEOS: Partial<Record<FeatureSlug, VideoId>> = {
  grid: "grid",
  health: "health",
  reviews: "reviews",
  leads: "leads",
};

export function featureVideo(slug: FeatureSlug): VideoId | null {
  return FEATURE_VIDEOS[slug] ?? null;
}

export function videoFile(id: VideoId, locale: Locale): string {
  return `/videos/${id}-${locale}.mp4`;
}

export function videoPoster(id: VideoId, locale: Locale): string {
  return `/videos/${id}-${locale}.jpg`;
}

export function videoPublicFiles(): string[] {
  return VIDEO_IDS.flatMap((id) => LOCALES.flatMap((locale) => [videoFile(id, locale), videoPoster(id, locale)])).sort();
}

export function versioned(file: string): string {
  return `${file}?v=${VIDEO_FINGERPRINT}`;
}

export function isoDuration(seconds: number): string {
  const whole = Math.round(seconds);
  const minutes = Math.floor(whole / 60);
  const rest = whole % 60;
  return `PT${minutes ? `${minutes}M` : ""}${rest || !minutes ? `${rest}S` : ""}`;
}

export function videoObject(id: VideoId, locale: Locale, text: { name: string; description: string }) {
  return {
    "@context": "https://schema.org",
    "@type": "VideoObject",
    name: text.name,
    description: text.description,
    thumbnailUrl: canonico(videoPoster(id, locale)),
    contentUrl: canonico(videoFile(id, locale)),
    uploadDate: VIDEO_UPLOAD_DATE,
    duration: isoDuration(VIDEO_SECONDS[id]),
    inLanguage: locale,
  };
}
