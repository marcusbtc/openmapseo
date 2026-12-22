export const PROJECT_REPO_URL = "https://github.com/marcusbtc/openmapseo";

export function sourceCodeUrl(): string {
  const v = process.env.SOURCE_CODE_URL?.trim();
  return v && /^https:\/\/\S+$/.test(v) ? v : publicRepoUrl();
}

export function publicRepoUrl(): string {
  const v = process.env.PUBLIC_REPO_URL?.trim();
  return v && /^https:\/\/[^\s"'<>]+$/.test(v) ? v.replace(/\/+$/, "") : PROJECT_REPO_URL;
}
