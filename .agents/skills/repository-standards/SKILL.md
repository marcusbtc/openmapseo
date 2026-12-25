---
name: repository-standards
description: How to name and how to finish work in the Open Map SEO repository. Use when you name a branch, open, label or merge a pull request, write or close an issue, hand work over, audit the repository, or prepare or publish a release.
---

# Repository standards

`scripts/repository-standards.mjs` owns every rule a machine can check: types, areas, labels, title and branch patterns, required sections and comments. Read the constants at its top for the current values. Change a rule there, not here.

The script reads GitHub through `gh`, so it reports what is on the public repository and not what is in your checkout. The `standards` workflow runs `label` and `check` on every pull request from a branch of this repository, and again when the title or the description changes. It skips a pull request from a fork, which has no permission to set labels, so a maintainer runs both commands there. A result there does not block the merge, but the owner merges only an `ok`.

## Name a branch and a pull request

- Branch: `type/kebab-case-name`, such as `fix/cron-throughput`. A Claude cloud session cannot choose its branch, so `claude/...` is accepted, and the type comes from the title.
- Title: `type(scope): summary`. The scope is the feature or platform folder, such as `grid` or `dataforseo`. The summary starts with a lowercase imperative verb and says what changes for the reader.
- Pick the type by what a user sees. Moved code is `refactor` even in a large diff. A correction is `fix` even when it adds a function.
- Add `!` before the colon when a self-hoster or an API client must act on upgrade. These count: a removed or renamed API tool or field, a renamed environment variable, a higher minimum Node.js version, stored data in a new place.

## A pull request is ready when

1. It does one thing, starts from `origin/dev` and goes into `dev`. When it needs another open pull request, it uses that branch as its base, and `## Scope` says so.
2. The sections of `.github/pull_request_template.md` are filled in. `## Why`, `## What changed` and `## Verification` stay. Delete another section that has nothing to say.
3. `## Verification` has the commands you ran and their results. For a change that people see, it also has a screenshot or the text that proves it. Write what you did not check.
4. A change in behavior has a test, and a new text is in the three languages of `messages/`.
5. `npm run typecheck`, `npm run lint`, `npm test` and `npx next build` pass on your machine. GitHub does not run them on a pull request into `dev`.
6. `node scripts/repository-standards.mjs label <n>` ran, and `node scripts/repository-standards.mjs check <n>` prints `ok`.

Open it ready for review, never as a draft. When every line above is true and it has no conflict, merge it into `dev` without asking the owner, because `dev` does not publish anything. A pull request from a fork waits for the owner.

Into `main`, only the owner approves a merge. An approval covers the pull requests that it names and nothing else.

Merge with a merge commit. Stacked pull requests go in from the bottom up, one at a time.

## An update from Dependabot is ready when

`.github/dependabot.yml` opens at most two pull requests a week into `dev`: one for the actions and one for the npm packages of the app and the extension. A new major version of a package stays out, because it needs a pull request of its own.

Someone finishes each one like any other pull request. The `standards` workflow fails until then.

1. The four commands above pass on its branch.
2. When it changes an action, the name of the step has the new version, in every workflow that uses it. Dependabot changes only the commit.
3. The required sections of the description are written, and a title over the limit is shorter.

## A batch goes to main when

Each merge to `main` runs the checks and deploys openmapseo.com, so pull requests wait in `dev` and go together.

1. `node scripts/repository-standards.mjs batch` counts 20 pull requests, or the owner asks for it earlier.
2. The four commands above passed on `dev`.
3. Copy `dev` to a branch with `git fetch origin dev && git push origin origin/dev:refs/heads/release/$(date +%F)`. The pull request goes from that branch into `main`, with the title `chore(release): publish N pull requests from dev` and the description that `batch` prints. Fill in `## Verification`. GitHub closes an issue only from a description that is merged into `main`, so keep the `fixes` lines there.
4. `label <n>` and `check <n>` ran, and the `check` job is green. When it fails, fix it in `dev` and then push `dev` to the `release/` branch once, because each push runs it again.
5. The owner approved it.

Never open the batch from `dev` itself: GitHub deletes the branch of a merged pull request. Merge the batch with a merge commit, never with squash, because the release notes read the merge commits inside. Then run `git fetch origin main dev && git switch --detach origin/dev && git merge --no-edit origin/main && git push origin HEAD:dev`.

An urgent fix goes alone only when the owner asks. It starts from `origin/main`, goes into `main` and has the label `urgent`. Bring `main` into `dev` with the same command after it.

## A merged pull request is finished when

1. It reached `main` in a batch, and the `ci` run on `main` passed. When it fails, fixing it comes before any other work.
2. Each issue it closes is finished, as described below.
3. What was left over is a new issue, linked from the pull request.
4. The branch is deleted, after the owner's approval.

## An issue can start when

It uses a form of `.github/ISSUE_TEMPLATE/`, or the same headings when you create it with `gh`. The title says the problem or the result in one plain sentence, without a type in front. It has one `type:` label and a checklist under `### Done when`. Each line of the checklist is a result that a person can check on a screen, in a test or in a log. `node scripts/repository-standards.mjs check-issue <n>` prints `ok`.

A person who reports a bug does not have to write the checklist. A maintainer adds it before the work starts.

This repository is public. Never put keys, customer data or details of a server in an issue. A security problem follows `SECURITY.md`.

## An issue is finished when

1. Every line under `### Done when` is ticked, and each one was checked on `main` after the merge.
2. A comment starts with the line `## Outcome` and links the pull request and the proof.
3. It is closed as completed, and `check-issue <n>` prints `ok`.

An issue that will not be done is closed as not planned. Its `## Outcome` comment gives the reason. Lines of the checklist that nobody did stay open. A part that is left over becomes a new issue, linked from the comment.

## Words that close

GitHub closes every issue and every pull request whose number comes after "close", "fix" or "resolve" in a merged description. A list such as "the open fixes #27 and #28" has closed pull requests that nobody finished.

- Write "fixes #N" only when the merge finishes every line of that issue.
- Write "part of #N" when it does one part.
- Name another pull request by its number alone.

Titles before #14 stay as they are, because their merge commits already quote them.

## Version numbers

The project is in beta, so versions start with 0.

- The middle number goes up only for a very large change: one with the `breaking` label, or one the owner calls large. `v0.2.4` becomes `v0.3.0`.
- Everything else, new features included, moves the last number. `v0.2.0` becomes `v0.2.1`.
- `v1.0.0` ends the beta. Only the owner decides that.

## Prepare a release

1. Run `node scripts/repository-standards.mjs audit`. Fix each `FAIL` first.
2. Run `node scripts/repository-standards.mjs next`. It prints the version and the pull requests in it.
3. Read the `## Blast radius` section of each pull request in the list. When one breaks an upgrade and has no `breaking` label, add the label and run `next` again.
4. Compare the last tag with `main` for `docs/account-api.md`, `.env.example`, `Dockerfile`, `docker-compose.yml`, `prisma/` and `engines` in `package.json`. Every change that asks for an action goes under `## Upgrading`.
5. On the branch `chore/release-vX.Y.Z`, run `npm version X.Y.Z --no-git-tag-version`. Bug reports send this version. Open the pull request into `dev` as `chore(release): vX.Y.Z` with the label `skip release notes`. It goes to `main` as the last one of a batch.
6. Create the draft: `gh release create vX.Y.Z --draft --target main --title vX.Y.Z --notes-file <file>`.

The Chrome extension has its own version in `extension/manifest.json`. Leave it alone here.

### Release notes

Write for a person who runs Open Map SEO, not for a contributor. Use this order and drop empty sections:

1. One or two sentences on what the release lets people do.
2. `## Upgrading`: one numbered step per action, with the exact variable, path or command.
3. `## Features`, `## Fixes`, `## Performance`: one line per change, ending with its pull request number.
4. `**Full changelog**:` and the compare link from the previous tag.

Each line needs a pull request or a diff that proves it. For the raw list, run `gh api repos/{owner}/{repo}/releases/generate-notes -f tag_name=vX.Y.Z -f target_commitish=main --jq .body`.

## Publish a release

Publishing notifies people and creates the tag, so ask the owner first.

1. Confirm that the `chore(release)` pull request reached `main` and the `ci` run on `main` passed.
2. Run `next` again. When a pull request landed after the draft, add it to the notes and recheck the version.
3. Run `gh release edit vX.Y.Z --draft=false --latest`.
4. Run `audit`. It confirms that the tag is on `main` and matches `package.json`.

Tag only commits on the public `main`. A maintainer checkout can hold a local `main` with unpublished history, and a tag pushed from it publishes that history. `gh release create --target` creates the tag on GitHub, so nothing local is pushed.

A published tag is permanent. Fix a bad release with a new patch version.
