import type { PostView } from "@/features/engines/analyses";

import { PostImage } from "./images/post-image";

export type CardTexts = {
  noImage: string;
  imageBroken: string;
  imageAlt: string;
  open: string;
};

export function PostCard({
  p,
  data,
  texts,
}: {
  p: Partial<PostView> & Pick<PostView, "texto">;
  data: string | null;
  texts: CardTexts;
}) {
  const cta = p.cta && p.cta !== "none" ? p.cta : null;
  const alt = texts.imageAlt.replace("{date}", data ?? "");
  const image = p.imagem ?? null;
  return (
    <article className="cx-post" data-post-item="">
      <PostImage src={image} alt={alt} notice={image ? texts.imageBroken : texts.noImage} />
      <div className="cx-post-body">
        {p.data ? (
          <p className="cx-post-date">
            <time dateTime={p.data}>{data}</time>
          </p>
        ) : null}
        <p className="cx-post-text">{p.texto}</p>
        {cta || p.link ? (
          <div className="cx-post-actions">
            {cta ? (
              p.ctaUrl ? (
                <a className="cx-post-cta" href={p.ctaUrl} target="_blank" rel="noopener noreferrer nofollow">
                  {cta}
                </a>
              ) : (
                <span className="cx-post-cta">{cta}</span>
              )
            ) : null}
            {p.link ? (
              <a className="cx-link cx-post-link" href={p.link} target="_blank" rel="noopener noreferrer nofollow">
                {texts.open}
              </a>
            ) : null}
          </div>
        ) : null}
      </div>
    </article>
  );
}
