export type HomeDestination = "/setup" | "/app" | "landing";

export function homeDestination(input: { installed: boolean; signedIn: boolean }): HomeDestination {
  if (!input.installed) return "/setup";
  if (input.signedIn) return "/app";
  return "landing";
}
