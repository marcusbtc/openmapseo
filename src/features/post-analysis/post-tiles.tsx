"use client";

import { ArrowUpRight, Pencil } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";

import { PostImage } from "@/features/posts/images/post-image";
import type { CtaKind } from "@/platform/google-business/local-posts";

const FIRST_TILES = 8;

export type ButtonNames = Record<CtaKind, string>;
export type TilePost = {
  id: string;
  date: string | null;
  text: string;
  button: string | null;
  buttonUrl: string | null;
  image: string | null;
  link: string | null;
  state: { name: string; bad: boolean } | null;
};

export type TileEdit = { label: string; lockedHint: string; canEdit: (id: string) => boolean; open: (id: string) => void };

export function PostTiles({ posts, edit }: { posts: TilePost[]; edit?: TileEdit }) {
  const t = useTranslations("app.postAnalysis");
  const [all, setAll] = useState(false);
  const shown = all ? posts : posts.slice(0, FIRST_TILES);
  return (
    <>
      <ul className="pa-tiles">
        {shown.map((post) => (
          <li key={post.id}>
            <PostTile post={post} edit={edit} />
          </li>
        ))}
      </ul>
      {posts.length > shown.length ? (
        <button type="button" className="oml-btn2 pa-more" onClick={() => setAll(true)}>
          {t("showAll", { n: posts.length })}
        </button>
      ) : null}
    </>
  );
}

function PostTile({ post, edit }: { post: TilePost; edit?: TileEdit }) {
  const t = useTranslations("app.motores");
  const locale = useLocale();
  const date = post.date ? new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" }).format(new Date(post.date)) : null;
  return (
    <article className="pa-tile" data-post-item="">
      <PostImage src={post.image} alt={t("pImageAlt", { date: date ?? "" })} notice={post.image ? t("pImageBroken") : t("pNoImage")} />
      <div className="pa-tile-body">
        <p className="pa-tile-meta">
          {post.date && date ? <time dateTime={post.date.slice(0, 10)}>{date}</time> : null}
          {post.state ? (
            <span className="oml-chip" data-tone={post.state.bad ? "bad" : "warn"}>
              {post.state.name}
            </span>
          ) : null}
          {post.button ? <TileButton name={post.button} url={post.buttonUrl} /> : null}
        </p>
        <p className="pa-tile-text">{post.text}</p>
        <div className="pa-tile-actions">
          {edit?.canEdit(post.id) ? (
            <button type="button" className="oml-btn2 oml-sm" onClick={() => edit.open(post.id)} data-post-edit="">
              <Pencil size={14} strokeWidth={1.8} aria-hidden="true" />
              {edit.label}
            </button>
          ) : null}
          {post.link ? (
            <a className="pa-link" href={post.link} target="_blank" rel="noopener noreferrer nofollow">
              {t("pOpen")}
              <ArrowUpRight size={14} strokeWidth={1.8} aria-hidden="true" />
            </a>
          ) : null}
        </div>
        {edit && !edit.canEdit(post.id) ? <p className="oml-s">{edit.lockedHint}</p> : null}
      </div>
    </article>
  );
}

function TileButton({ name, url }: { name: string; url: string | null }) {
  if (!url) return <span className="oml-tag">{name}</span>;
  return (
    <a className="oml-tag" href={url} target="_blank" rel="noopener noreferrer nofollow">
      {name}
    </a>
  );
}
