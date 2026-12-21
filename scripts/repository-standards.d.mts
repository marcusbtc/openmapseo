export type PullRequest = {
  number: number;
  title: string;
  body: string;
  branch: string;
  fork: boolean;
  labels: string[];
  files: { path: string; changes: number }[];
};
export const LABELS: { name: string; color: string; description: string }[];
export const TYPES: Record<string, string>;
export const BREAKING_LABEL: string;
export const SKIP_NOTES_LABEL: string;
export const BODY_SECTIONS: string[];
export function areaLabels(files: PullRequest["files"]): string[];
export function labelChanges(pullRequest: PullRequest): { add: string[]; remove: string[] };
export function pullRequestProblems(pullRequest: PullRequest): string[];
export function nextVersion(tag: string, pullRequests: Pick<PullRequest, "labels">[]): string;
export function releaseProblems(release: { tag: string; onMain: boolean; packageVersion: string }): string[];
