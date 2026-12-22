export type SiteRequest = { path: string; search: string; signedIn: boolean };

export type ForwardToSite = (headers: Headers, request: SiteRequest) => void;

export const forwardToSite: ForwardToSite = () => undefined;
