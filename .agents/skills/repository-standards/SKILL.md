---
name: repository-standards
description: Naming, labels and releases for the Open Map SEO repository. Use when you name a branch, open or label a pull request, audit the repository, or prepare or publish a release.
---

# Repository standards

`scripts/repository-standards.mjs` owns every rule a machine can check: types, areas, labels, title and branch patterns, required description sections. Read the constants at its top for the current values. Change a rule there, not here.

The script reads GitHub through `gh`, so it reports what is on the public repository and not what is in your checkout.

## Name a branch and a pull request

- Branch: `type/kebab-case-name`, such as `fix/cron-throughput`.
- Title: `type(scope): summary`. The scope is the feature or platform folder, such as `grid` or `dataforseo`. The summary starts with a lowercase imperative verb and says what changes for the reader.
- Pick the type by what a user sees. Moved code is `refactor` even in a large diff. A correction is `fix` even when it adds a function.
- Add `!` before the colon when a self-hoster or an API client must act on upgrade. These count: a removed or renamed API tool or field, a renamed environment variable, a higher minimum Node.js version, stored data in a new place.

## Open a pull request

1. Fill in every section of `.github/pull_request_template.md`. Delete an optional section that has nothing to say. Under `## Verification`, write the commands you ran and their results.
2. Run `node scripts/repository-standards.mjs label <n>`. It sets the type label from the title and the area labels from the changed lines.
3. Run `node scripts/repository-standards.mjs check <n>`. The pull request is ready when this prints `ok`.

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
5. On the branch `chore/release-vX.Y.Z`, run `npm version X.Y.Z --no-git-tag-version`. Bug reports send this version. Open the pull request as `chore(release): vX.Y.Z` with the label `skip release notes`.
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

1. Confirm that the `chore(release)` pull request is merged and the `ci` run on `main` passed.
2. Run `next` again. When a pull request landed after the draft, add it to the notes and recheck the version.
3. Run `gh release edit vX.Y.Z --draft=false --latest`.
4. Run `audit`. It confirms that the tag is on `main` and matches `package.json`.

Tag only commits on the public `main`. A maintainer checkout can hold a local `main` with unpublished history, and a tag pushed from it publishes that history. `gh release create --target` creates the tag on GitHub, so nothing local is pushed.

A published tag is permanent. Fix a bad release with a new patch version.
