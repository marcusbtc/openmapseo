export type SharedRead = { screen: string; read: string; why: string };

export const SHARED_READS: readonly SharedRead[] = [
  { screen: "/app/posts", read: "GoogleProfile.findFirst id", why: "A post without a business belongs to the main one, so the screen needs to know which one that is." },
  { screen: "/app/posts", read: "GoogleProfile.findMany id", why: "A post of a removed business belongs to the main one, so the screen needs the list of businesses in use." },
  { screen: "/app/reviews", read: "GoogleProfile.findFirst id", why: "A review of no business in use belongs to the main one, so the screen needs to know which one that is." },
  { screen: "/app/reviews/queue", read: "GoogleProfile.findMany googleLocation", why: "Opening the queue first copies the saved reviews of the account into the list. Nothing of it is shown." },
  { screen: "/app/reviews/queue", read: "ProfileReview.findMany reviewName,state,draft,draftCredits,googleReply,publishedAt", why: "Opening the queue first copies the saved reviews of the account into the list. Nothing of it is shown." },
];
