# MetaMCP by Mktotoy

Guidance for coding agents working in this repo. Read [`FORK.md`](FORK.md) before changing anything: it says where the code comes from and records every change of this fork.

## What this repo is

A fork of [`Umbrella-IT-Group/metamcp`](https://github.com/Umbrella-IT-Group/metamcp), itself a fork of [`metatool-ai/metamcp`](https://github.com/metatool-ai/metamcp). Umbrella's own record is [`UMBRELLA_FORK.md`](UMBRELLA_FORK.md); its branch, deploy and image sections describe Umbrella's setup, not this one.

- `umbrella` is the default branch and the one to run. Branch off it and open pull requests against it (merge commit, no squash).
- Umbrella's branch is never merged as a whole: it has removed features this fork uses (`FORK.md`, Following Umbrella). Pick its fixes one at a time.
- GitHub Actions have not run on this fork's pull requests since 2026-12-22, so run the checks below yourself.

## Build, test, land

Run this before you push (`CONTRIBUTING.md`, How to contribute):

```bash
pnpm install --frozen-lockfile
pnpm --filter @repo/zod-types build
pnpm --filter @repo/trpc build
pnpm -C apps/backend test
pnpm -C apps/frontend test
pnpm -C apps/frontend build
pnpm check-types
```

`pnpm lint` is advisory. Tests and docs land in the same change as the code. One concern per pull request. Every workflow `uses:` stays pinned to a commit SHA and the Dockerfile base image to a digest; a test guards this. No secrets or internal hostnames in code, comments, tests or commit messages. A change to the fork's behavior gets a row at the bottom of the table in `FORK.md` (newest last), an entry in `CHANGELOG.md` and a new version (`FORK.md`, Version number). A change that stops an existing install working, or makes it need a setting it did not need before, also gets a row in [`UPGRADING.md`](UPGRADING.md) (newest last), and the variable it names goes in `example.env`; a test fails when a row has no pull request in `FORK.md` or `UMBRELLA_FORK.md` or names a variable `example.env` does not document.

## Non-goals

- Merging Umbrella's branch, or the original's `ai-dev`, as a whole.
- Public issues or pull requests that describe an unfixed vulnerability. Follow `SECURITY.md`.
- Deploying. That is the owner's decision.
