export type SharedRead = { screen: string; read: string; why: string };

export const SHARED_READS: readonly SharedRead[] = [
  { screen: "/app/posts", read: "GoogleProfile.findFirst id", why: "A post without a business belongs to the main one, so the screen needs to know which one that is." },
  { screen: "/app/posts", read: "GoogleProfile.findMany id", why: "A post of a removed business belongs to the main one, so the screen needs the list of businesses in use." },
];
