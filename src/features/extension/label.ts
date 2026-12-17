const DEFAULTS = new Set(["opengbp", "open map local", "open map seo"]);

function withoutEmail(value: string | null | undefined) {
  const clean = (value ?? "").trim();
  return clean.includes("@") ? "" : clean;
}

function mailbox(value: string | null | undefined) {
  const clean = (value ?? "").trim();
  return clean.includes("@") ? clean.slice(0, clean.indexOf("@")).trim() : "";
}

export function accountLabel(accountName: string | null | undefined, personName: string | null | undefined) {
  const business = withoutEmail(accountName);
  if (business && !DEFAULTS.has(business.toLowerCase())) return business;
  return withoutEmail(personName) || business || mailbox(personName) || mailbox(accountName);
}
