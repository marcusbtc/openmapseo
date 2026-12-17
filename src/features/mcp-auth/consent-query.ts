export type Search = Record<string, string | string[] | undefined>;

const PLUGIN_ONLY = /^(sig|exp|ba_.*)$/;

export function searchQuery(search: Search): URLSearchParams {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(search)) {
    if (typeof value === "string") params.append(name, value);
    else if (Array.isArray(value)) for (const item of value) params.append(name, item);
  }
  return params;
}

export function authorizeParams(signed: URLSearchParams): URLSearchParams {
  const params = new URLSearchParams();
  for (const [name, value] of signed) if (!PLUGIN_ONLY.test(name)) params.append(name, value);
  return params;
}
