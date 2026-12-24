import { CalendarDays, Megaphone, Tag, type LucideIcon } from "lucide-react";

import { POST_KIND_ATTR, type Post, type PostKind } from "../model";

const ICONS: Record<PostKind, LucideIcon> = { novidade: Megaphone, oferta: Tag, evento: CalendarDays };

export function PostThumb({ post, size = 20 }: { post: Pick<Post, "tipo" | "imageUrl">; size?: number }) {
  const Icon = ICONS[post.tipo];
  return (
    <span className="pd-thumb" data-type={POST_KIND_ATTR[post.tipo]}>
      {post.imageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={post.imageUrl} alt="" loading="lazy" referrerPolicy="no-referrer" />
      ) : (
        <Icon size={size} strokeWidth={1.5} aria-hidden="true" />
      )}
    </span>
  );
}
