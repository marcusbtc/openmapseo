export type SharedRead = { screen: string; read: string; why: string };

export const SHARED_READS: readonly SharedRead[] = [
  { screen: "/app/grid/scheduled", read: "GoogleProfile.findFirst id", why: "A campaign of a business out of use is listed with the main one, so the screen needs to know which one that is." },
  { screen: "/app/insights", read: "ConnectedAccount.findUnique id,encryptedToken,encryptedRefreshToken,encryptedApp,externalAccountId,validatedAt,expiresAt", why: "The account has one Google connection, used for every business. Its address is the main one, and is not shown." },
  { screen: "/app/posts", read: "GoogleProfile.findFirst id", why: "A post without a business belongs to the main one, so the screen needs to know which one that is." },
  { screen: "/app/posts", read: "GoogleProfile.findMany id", why: "A post of a removed business belongs to the main one, so the screen needs the list of businesses in use." },
  { screen: "/app/reviews", read: "GoogleProfile.findFirst id", why: "A review of no business in use belongs to the main one, so the screen needs to know which one that is." },
  { screen: "/app/reviews/queue", read: "GoogleProfile.findMany googleLocation", why: "Opening the queue first copies the saved reviews of the account into the list. Nothing of it is shown." },
  { screen: "/app/reviews/queue", read: "ProfileReview.findMany reviewName,state,draft,draftCredits,googleReply,publishedAt", why: "Opening the queue first copies the saved reviews of the account into the list. Nothing of it is shown." },
  { screen: "/app/reviews/themes", read: "GoogleProfile.findFirst id", why: "Reviews of no business in use belong to the main one, so a business without synced reviews needs to know which one that is." },
  { screen: "/app/search-console", read: "ConnectedAccount.findUnique id,encryptedToken,encryptedRefreshToken,encryptedApp,externalAccountId,validatedAt,expiresAt", why: "The account has one Google connection, used for every business. The website read through it is the one of the open business." },
];
