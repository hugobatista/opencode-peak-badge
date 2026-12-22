# Contributing to opencode-peak-badge

Thank you for considering contributing to opencode-peak-badge! Before diving in, please read these guidelines carefully.

## Before You Write Any Code

**Open an issue first.** For anything beyond a small bug fix, typo, or documentation improvement, please open an issue and wait for a response before writing code. This can save you hours of work on something that won't be merged.

If an issue already exists, comment on it to signal your intent so work isn't duplicated.

## Pull Request Size

**Keep PRs small and focused on a single concern.**

- **Target under ~300 lines changed** (excluding lock files and generated code)
- **One PR = one thing.** Don't bundle a bug fix with a refactor with a new feature
- If your change is naturally large, break it into a chain of smaller PRs

PRs that are too large to review efficiently will be asked to be split.

## Prerequisites

- **Bun** (installed globally) — see [bun.sh](https://bun.sh)
- **OpenCode 2.6+** for validating the Psychoscript Desktop GUI and host APIs
  (`opencode plugin add`, local `--plugin-dir`, or the Desktop app)

CI does not pin Bun. It reads the Bun version embedded in the OpenCode release
and uses it for install, build and tests. The test job runs against both the
minimum supported host (`2.6.0`) and the latest stable release. The lint and test
jobs also install the matching `@opencode/plugin`/`@opencode/theme` versions on
top of the locked baseline with `--no-save`. Run `bun run check:host` to compare
your local Bun with the latest host.

## Getting Started

1. **Fork the repository** on GitHub
2. **Clone your fork** locally:
   ```bash
   git clone https://github.com/YOUR_USERNAME/opencode-peak-badge.git
   ```
3. **Create a branch** with a descriptive name:
   ```bash
   git checkout -b fix/description-of-fix
   # or
   git checkout -b feat/description-of-feature
   ```
4. Install dependencies:
   ```bash
   bun install
   ```
5. **Make your changes** and validate before pushing:
   ```bash
   bun run typecheck && bun test && bun run build && bun run check:package && bun run check:tarball
   ```
6. **Push and open a PR** against the `master` (or `main`) branch, filling in the PR template completely.

## Pre-release checklist

```sh
bun install
bun run typecheck
bun run build
bun test
bun run check:package
bun run check:tarball
npm pack --dry-run
```

Inspect the pack list (`dist/`, `gui/`, `README.md`, `LICENSE` only). The package
must include `dist/server.js`, `dist/tui.js`, their declarations and
`gui/plugin.toml`; it must not include `dist/gui-experimental.cjs`,
`vite.config.*` or the legacy `tsconfig.gui.json`. Confirm `package.json` and
`gui/plugin.toml` versions match; the Desktop About row reads the version over
the `version` RPC. Confirm the README documents every requested capability/trust
prompt and the background-service cache/restart note. Scan for secrets before
`npm publish`.

Manual Desktop check when preparing a release (OpenCode Desktop 2.6+):

1. Build and load the GUI with
   `opencode-desktop --plugin-dir /abs/path/to/opencode-peak-badge/gui --plugin-hot`.
2. If an existing OpenCode 2.6 background service was running before a
   `package.json` `exports`/GUI target change, restart it (`opencode service
   restart`, or stop/start the service/app) before checking visibility. A
   Desktop-only restart keeps stale targets (`ignoring invalid
   ./gui-experimental export` / `Unsupported ./gui-experimental target` in the
   logs).
3. Approve the trust prompt (`server-write`), verify the README capability/trust
   section matches `gui/plugin.toml`, and check the header chip, Home strip,
   tooltip, Settings page load/save/reset, debug path/copy/reveal/clear and About
   version.
4. Verify settings shared with the TUI in both directions locally. On OpenCode
   2.6.7+, also verify the GUI when served by a remote `opencode serve` or
   OpenCode Web: it must load without a wildcard event error and stay scoped to
   its origin server (hub plugins stay confined to the hub).

Do not publish, tag or create a release without explicit authorization.

## Response Time Expectations

Reviews may take a few days depending on availability. A PR sitting without a response is not a rejection. Please feel free to leave a polite ping after a week if there's been no activity.

## Thank You

Every contribution makes a real difference. Thank you for taking the time to improve opencode-peak-badge.
