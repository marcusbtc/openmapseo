import { list, obj } from "./json";
import { LocalPostsError, localPostsBase, requestGoogle } from "./local-posts-api";

export type ProfilePhoto = { name: string; url: string; thumbnailUrl: string; category: string | null };

type Fetch = (url: string, init: RequestInit) => Promise<Response>;

const LOCATION = /^accounts\/[\w-]+\/locations\/[\w-]+$/;

function httpsUrl(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 2000) return null;
  try {
    return new URL(value).protocol === "https:" ? value : null;
  } catch {
    return null;
  }
}

export function readProfilePhotos(body: unknown): ProfilePhoto[] {
  return list(obj(body).mediaItems).flatMap((raw) => {
    const item = obj(raw);
    const url = httpsUrl(item.googleUrl);
    if (item.mediaFormat !== "PHOTO" || !url || typeof item.name !== "string") return [];
    const category = obj(item.locationAssociation).category;
    return [{ name: item.name, url, thumbnailUrl: httpsUrl(item.thumbnailUrl) ?? url, category: typeof category === "string" ? category : null }];
  });
}

export async function listProfilePhotos({ token, location, fetch: fetchImpl = fetch, base = localPostsBase() }: { token: string; location: string; fetch?: Fetch; base?: string }): Promise<ProfilePhoto[]> {
  if (!LOCATION.test(location)) throw new LocalPostsError("nao_encontrado", "connection without the business");
  return readProfilePhotos(await requestGoogle(fetchImpl, token, "GET", `${base}/${location}/media?pageSize=100`));
}
