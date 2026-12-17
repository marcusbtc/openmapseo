import { getLocale, getTranslations } from "next-intl/server";

import { parseLocale } from "@/platform/i18n/locale";

import { VIDEO_HEIGHT, VIDEO_WIDTH, versioned, videoFile, videoObject, videoPoster, type VideoId } from "./videos";

export async function SiteVideo({ id }: { id: VideoId }) {
  const t = await getTranslations(`site.videos.${id}`);
  const locale = parseLocale(await getLocale());
  const name = t("name");
  const caption = t("caption");
  const recorded = (await getTranslations("site"))("videoRecorded");
  return (
    <figure className="site-video">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(videoObject(id, locale, { name, description: caption })) }}
      />
      <video
        controls
        muted
        playsInline
        preload="none"
        width={VIDEO_WIDTH}
        height={VIDEO_HEIGHT}
        poster={versioned(videoPoster(id, locale))}
        aria-label={name}
        data-video={id}
      >
        <source src={versioned(videoFile(id, locale))} type="video/mp4" />
      </video>
      <figcaption>
        {caption} {recorded}
      </figcaption>
    </figure>
  );
}
