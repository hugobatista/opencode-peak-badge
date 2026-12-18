# opencode-peak-badge

[![GitHub Tag](https://img.shields.io/github/v/tag/hugobatista/opencode-peak-badge?logo=github&label=latest)](https://go.hugobatista.com/gh/opencode-peak-badge/releases)
[![CI](https://img.shields.io/github/actions/workflow/status/hugobatista/opencode-peak-badge/ci.yml?label=CI)](https://go.hugobatista.com/gh/opencode-peak-badge/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/opencode-peak-badge.svg)](https://www.npmjs.com/package/opencode-peak-badge)
[![Check my other OpenCode addons](https://img.shields.io/badge/Check_my_other-OpenCode_addons-1f6feb?logo=opencode&logoColor=white)](https://github.com/stars/hugobatista/lists/my-opencode-addons)

`[PEAK]` / `[OFF-PEAK]` badge for OpenCode TUI and OpenCode Desktop. It follows
the active model's configured peak-hour rules; running subagents are included and
peak wins. Settings are stored by the plugin's server and shared by both
surfaces; changes apply live.

![TUI with the peak badge](docs/demo-peak.png)

## Features

- TUI: footer badge for the session (`prompt.footer.status`) and Home
  (`home.footer.status`), plus a `/peak-badge` settings editor.
- Desktop (OpenCode 2.6+): a theme-aware session header pill (`session.header`),
  a status strip on Home (`window.bottom`) and a **Settings → Peak Badge** page.
  Peak shows an amber-tinted capsule, progress ring or pulsing dot; off-peak
  stays quiet. Hovering the badge opens a rich tooltip with the model, a 24 h
  timeline, the next change and remaining time. Settings include a live preview
  and a 24 h timeline. The Desktop half is a zero-build Psychoscript folder
  (`gui/`) loaded from the local sidecar.
- Shared settings: the TUI and Desktop read and write the same server-stored
  object; an edit in either client updates the other.
- Provider-agnostic; built-in rules cover DeepSeek models.
- Tracks running subagent sessions; if any is peak, the parent shows `[PEAK]`.
- Optional countdown suffix in the badge (e.g. `[PEAK] 2h15`) showing the time
  remaining until the next peak/off-peak change. Off by default; enable
  `showCountdown` in Settings or `/peak-badge`.
- Configurable models, UTC windows, labels, polling and fallback (`alwaysShow`).

## Requirements

- **OpenCode 2.6.0 or newer.** The Desktop GUI is a zero-build Psychoscript
  folder (`gui/plugin.toml` + `gui/init.tsx`) and requires OpenCode Desktop 2.6+.
  The server and TUI parts use the normal 2.6 host APIs.
- **Bun** for development.

OpenCode `2.4.4`–`2.5.x` is supported only by the frozen legacy release
`0.8.0`; OpenCode V1 uses `0.3.0`. See the compatibility table below.

| OpenCode | Plugin release | GUI |
|---|---|---|
| 1.x | `0.3.0` (frozen) | legacy V1 TUI |
| 2.4.4 – 2.5.x | `0.8.0` (frozen, exact pin) | legacy Solid/Vite GUI (`dist/gui-experimental.cjs`) |
| 2.6.x+ | `0.9.0`+ | zero-build Psychoscript `gui/` folder |

There is no dual GUI in one package: `0.9.0` requires OpenCode `>=2.6.0`, and
`0.8.0` remains the last release for OpenCode `<2.6`.

## Install

```sh
opencode plugin add opencode-peak-badge
```

This writes the package to the global `opencode.json(c)`, which both the TUI and
Desktop read.

Manual alternative:

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": ["opencode-peak-badge"]
}
```

Settings are edited in the app, not in `opencode.json(c)`. Keep the package entry
as a string; the object form with `options` is no longer read (see
[Breaking change](#breaking-change-in-060)).

Keep the package in `opencode.json(c)`, not only in `cli.json`: the TUI loads its
part from the connected server, and the shared settings need the plugin's server
part. `cli.json` is only for TUI-only plugins.

OpenCode reloads plugins when config changes; `/reload` forces a full reload. A
package update may need a client restart. The Desktop loads its Psychoscript GUI
from the local sidecar only, so install the package on the local sidecar too (a
remote server gets the server/TUI parts, not the Desktop GUI). On first launch of
the 0.9.0 GUI, approve the plugin trust prompt; see
[Permissions and trust](#permissions-and-trust) for the requested capability and
[Updating and service cache](#updating-and-service-cache) for export-changing
updates.

### Permissions and trust

`gui/plugin.toml` requests only the capabilities the plugin needs:

| Capability | Used for |
|---|---|
| `server-write` | Desktop GUI calls through `Server.RpcAsync` to the plugin's server RPCs: `peak-badge.settings` (`get`/`set`/`reset`/`version`) to share settings with the TUI, and `peak-badge.debug` (`info`/`clear`) to read or clear the debug log. It also listens for the server's `rpc.peak-badge.settings.updated` event so external edits apply live. |

No other capabilities are requested (no workspace writes, process spawn, direct
network access, terminal, secrets, embeds, auxiliary windows, microphone,
clipboard reads or power control).

Desktop asks you to enable the plugin on first load and lists the GUI folder
provenance plus the requested capabilities. Approval is tied to the SHA-256 hash
of the files in `gui/`: changing any GUI file asks again. Disable or remove the
plugin in **Settings → Extensions → Plugins** (or
`opencode plugin remove opencode-peak-badge`).

### Updating and service cache

OpenCode's background service caches package entrypoints from `package.json` at
startup. After updating a package whose `exports` or GUI target changed — in
particular upgrading from the legacy 2.5 package (`dist/gui-experimental.cjs`)
to 0.9.0 (`gui/plugin.toml`) while OpenCode 2.6 was already running — restart the
background service:

```sh
opencode service restart
```

Or stop/start the service or app completely, then reopen/reload Desktop.
Restarting only the Desktop window does not refresh the cached entrypoints.
While the cache is stale, Desktop shows no Peak Badge GUI or settings page and
the logs report `ignoring invalid ./gui-experimental export` or
`Unsupported ./gui-experimental target: …/dist/gui-experimental.cjs`. Edits to
`gui/` source alone do not need this restart; changed GUI files only ask for
trust again.

Verify with a tracked model (for example `opencode-go/deepseek-v4-flash`): the TUI
footer badge, or the Desktop header chip. To force a state, see
[Evaluation](#evaluation).

### Desktop surfaces

- **Session:** `session.header` pill next to the context indicator. The active
  timeline uses the composer model (`Composer.Model()`); a cached hidden timeline
  uses the session's committed model. Compact headers show only the indicator
  (or the label for the Text only style). With **Show countdown in badge** and
  **Progress ring** enabled, a `ui.progressCircle` ring shows the elapsed share
  of the current peak/off-peak segment and the countdown uses `ui.metric`; with
  the countdown off, the peak dot can pulse. The exact order relative to native
  header actions is host-controlled; `order` only sorts plugin contributions.
- **Home / draft:** `window.bottom` strip shown while no session is routed. It
  follows the active draft composer model from `Composer.Model()`. It is shown
  only when that model matches a tracking rule (or `alwaysShow` is on);
  otherwise no badge is shown. Wide strips add the next-change summary, a compact
  24 h timeline and the current UTC clock; narrow strips keep the badge only.
- **Tooltip:** hovering the session chip or Home strip shows a rich card with the
  state, model, 24 h UTC peak-window timeline, next change in local and UTC time
  (e.g. `11:00 local · 10:00 UTC`), remaining time and footer (weekdays only,
  window count). Without a predictable change the next-change value shows
  `None`.
- **Appearance:** `style` selects Pill (tinted capsule in peak), Compact
  (indicator and text, no capsule) or Text only (no leading indicator). The peak
  state and tints derive from the host's semantic warning token
  (`status-warning`) and resolved theme tokens; off-peak uses muted text. Colors
  and gradients follow the active light/dark theme. Pulse and badge transitions
  respect the host's reduced-motion preference.
- The parent session chip aggregates running subagents. A subagent's own header
  follows that subagent's model.
- **Settings → Peak Badge** edits the shared settings and includes a live preview
  of both states, a 24 h UTC timeline under Peak windows, the style segmented
  control, and Progress ring / Pulse when peak switches.
- Settings → Extensions → Plugins can disable the GUI.

![Desktop session with the peak badge and rich tooltip](docs/demo-desktop-session.png)

![Desktop Home strip with the peak badge and rich tooltip](docs/demo-desktop-home.png)

### OpenCode V1 (legacy)

`0.3.0` is the last V1-compatible release; npm `latest` is 2.6+. Pin it:

```sh
opencode plugin opencode-peak-badge@opencode-v1 --global
```

Or in `~/.config/opencode/tui.json`:

```jsonc
{ "plugin": ["opencode-peak-badge@opencode-v1"] }
```

### OpenCode 2.4–2.5 (legacy GUI)

`0.8.0` is the last release with the legacy Solid/Vite Desktop GUI. It is frozen
for OpenCode `2.4.4`–`2.5.x`; pin it exactly:

```sh
opencode plugin add opencode-peak-badge@0.8.0
```

Or in `opencode.json(c)`:

```jsonc
{ "plugins": ["opencode-peak-badge@0.8.0"] }
```

Do not use `0.9.0` on OpenCode `<2.6`; its Psychoscript GUI requires 2.6+.

## Settings

Settings live on the server in the plugin's storage (KV) and are shared by every
TUI and Desktop window connected to that server. Changes apply live: a save in
the Desktop updates the TUI badge, and a save in the TUI updates the Desktop.

- **Desktop:** Settings → Peak Badge.
- **TUI:** command palette → **Peak Badge settings**, or `/peak-badge`
  (`/peakbadge` also works).

The TUI has no plugin settings page in its native Settings screen; the command
opens the host's select/prompt/confirm dialogs. Both editors change the same
object. Both show the installed plugin version in their **About** entry: the TUI
reads it from the package, and the Desktop reads it from the server's `version`
RPC. When the plugin is disabled, only **General → Enabled** and **About** remain;
enable it to edit the other settings.

![Desktop Settings → Peak Badge page](docs/demo-desktop-settings.png)

### Defaults

| Setting | Default | Description |
|---|---|---|
| `enabled` | `true` | Show the badge. Off hides it and stops polling; settings stay available. |
| `models` | DeepSeek patterns | Rules to track. One entry per row: exact `provider/model`, `re:<regex>`, or a JSON object. Replaces the defaults; an empty list tracks nothing. |
| `windows` | `[["01:00","04:00"],["06:00","10:00"]]` | Peak windows in UTC. Each is `["HH:MM","HH:MM"]`, half-open; end ≤ start wraps midnight. An empty list means no peak windows. |
| `weekdaysOnly` | `true` | Weekends are always off-peak. |
| `pollSeconds` | `10` | Recompute interval (minimum 1). Live events also trigger updates. |
| `labelPeak` | `"[PEAK]"` | Peak label. |
| `labelOffPeak` | `"[OFF-PEAK]"` | Off-peak label. |
| `subagents` | `true` | Include running subagent sessions; peak wins. |
| `alwaysShow` | `false` | Show the main model even without a matching rule, using the top-level windows. |
| `style` | `"pill"` | Desktop badge appearance: `pill`, `compact`, or `text`. |
| `showModel` | `false` | Append the detected `provider/model` to the badge. |
| `showCountdown` | `false` | Append the time remaining until the next peak/off-peak change to the badge (e.g. `2h15`). Off by default. |
| `showRing` | `true` | Desktop: draw the elapsed share of the current window as a progress ring when the countdown is shown. |
| `pulse` | `true` | Desktop: gently pulse the status dot while in peak when no ring is shown (off under reduced motion). |
| `debug` | `false` | Write `[peak-badge]` diagnostic lines to the plugin log file on the server. |
| `fakeTime` | unset | Fixed ISO timestamp for testing. Empty uses the real clock. |

**Reset settings** restores this table for both surfaces.

### Debug log

**Debug logging** writes settings changes and any diagnostic lines the clients
or server report to a per-user file. It never includes prompts, command output,
tokens or credentials.

- Linux: `$XDG_STATE_HOME/opencode/peak-badge/debug.log`, falling back to
  `~/.local/state/opencode/peak-badge/debug.log`.
- macOS: `~/Library/Application Support/opencode/peak-badge/debug.log`.
- Windows: `%LOCALAPPDATA%\opencode\peak-badge\debug.log`.

The file is capped at 1 MiB and rotated to `debug.log.1`. The Desktop **Debug**
section shows its server-side path and can copy, reveal or clear it; the TUI
dialog shows the same path and can clear it. Clearing removes the active log and
its rotated backup. Debug RPC writes, including warnings and errors, are
recorded even when debug logging is off.

### Model matching

- Exact `provider/model`, case-insensitive.
- `re:<pattern>` regex, case-insensitive.
- JSON object for per-model overrides: `{ "id": "provider/model", "windows": [...], "weekdaysOnly": false }`, or the same with `pattern` instead of `id`.
- Exact entries beat regex patterns; otherwise the first match wins. Invalid
  patterns are ignored.
- JSON escapes backslashes: use `"re:^opencode-go/deepseek\\.v4"` inside the object
  text. Plain regex rows do not need JSON escaping.

The shared models setting stores one raw line per entry. Both the Desktop and
TUI editors show and edit that list:

```text
opencode-go/deepseek-v4-flash
re:^opencode/deepseek
{"pattern":"^my-provider/.*$","windows":[["09:00","17:00"]],"weekdaysOnly":false}
```

### Scope

- Settings are **per server**. A TUI connected to a different server sees that
  server's settings.
- The Desktop GUI loads only from the local sidecar, so Desktop settings and
  badges target the window's active server. A remote server with the plugin
  installed still provides its server and TUI parts, but the Desktop GUI does not
  load there; a Desktop window showing a session from a remote server without the
  plugin server part shows a connection warning in Settings and uses defaults.
- Removing the plugin leaves the stored settings in the server's KV; reset them
  before uninstalling if you want a clean slate.
- If the server is unreachable, clients keep the last known settings (or the
  defaults). The Desktop page shows a connection warning with a Retry action.

### Breaking change in 0.6.0

Plugin `options` in `opencode.json(c)` are no longer read, and there is no
migration. Re-enter any customization in Settings → Peak Badge or `/peak-badge`.
The `fakeTime` option is replaced by the `fakeTime` setting; the
`OPENCODE_PEAK_HOURS_FAKE_TIME` environment variable remains a TUI-only test
override.

### Breaking change in 0.7.0

The old `debug` setting (append `provider/model` to the badge) is renamed to
`showModel`. A stored value is migrated automatically: a settings object without
`showModel` maps its `debug` flag to `showModel` and starts the new `debug`
logging setting at `false`.

### Breaking change in 0.9.0

- **Desktop GUI replaced.** The legacy Solid/Vite bundle
  (`dist/gui-experimental.cjs`) is gone. OpenCode 2.6+ loads the zero-build
  Psychoscript folder `gui/` (`gui/plugin.toml` + `gui/init.tsx`). There is no
  dual GUI in one package; OpenCode `2.4.4`–`2.5.x` must stay on the frozen
  `0.8.0` release (`opencode plugin add opencode-peak-badge@0.8.0`).
- **Requirement change:** `0.9.0` requires OpenCode `>=2.6.0` (Desktop 2.6+ for
  the GUI). Server-stored settings keep the same shape and are preserved on
  upgrade; the old stored `debug`/`showModel` migration still applies.
- **Trust prompt and capability:** the Desktop GUI declares
  `capabilities = ["server-write"]` for settings/debug RPCs; approve the trust
  prompt on first load. See [Permissions and trust](#permissions-and-trust).
- **Local-sidecar GUI:** Desktop reads the GUI only from the local sidecar; see
  [Scope](#scope).
- **Visual adaptation:** the Desktop page uses the host's settings list/row
  controls and semantic theme tokens. The peak badge color uses
  `status-warning` instead of the removed `--v2-orange-*` CSS variables.

## Behavior

- **TUI model source:** committed session model, plus the uncommitted picker
  selection from `$XDG_STATE_HOME/opencode/model.json`. A committed model wins;
  Home uses the pick, then `client.model.default()`.
- **Desktop model source:** the active session header uses the composer model
  (`Composer.Model()`) when the timeline is on screen, else the session's
  committed model. The Home/draft strip follows the draft composer model when
  that model has a matching rule (or `alwaysShow` is on); otherwise no badge is
  shown.
- **Subagents:** running descendant sessions from the host `Sessions` service;
  peak wins. Setting `subagents` to false ignores them; `alwaysShow` only affects
  the main model.
- **Countdown:** optional suffix showing the time remaining until the next
  peak/off-peak transition, e.g. `[PEAK] 2h15` means peak ends in 2 hours
  15 minutes and `[OFF-PEAK] 45m` means peak starts in 45 minutes. The TUI has
  no tooltip, so this suffix is how TUI users can see the remaining time. It is
  **off by default**; enable **Show countdown in badge** in Desktop Settings →
  Peak Badge or TUI `/peak-badge`. Formats are `<1m`, `45m`, `2h15`, and
  `1d 4h` (minutes are dropped once days show). It follows the same contributing
  rules as the tooltip, refreshes on `pollSeconds`, and is omitted when there is
  no predictable change (for example `windows: []`).
- **Tooltips:** Desktop only. The rich tooltip and its 24 h timeline are computed
  from every contributing rule (main model and subagents), so they can show a
  time later than one model's own window end. The next-change row shows both the
  local and UTC clock; the timeline itself is labelled UTC, matching the
  configured windows. The plain tooltip text also names the next transition in
  local time.
- **Desktop appearance:** `style`, `showRing` and `pulse` only change the Desktop
  rendering; the TUI keeps its text badge and can still edit the shared settings.
  The progress ring is the elapsed share `(now - since) / (until - since)` of the
  current aggregate peak/off-peak segment, and is hidden when there is no
  predictable transition or the countdown is off.
- **Peak hours:** UTC defaults are Mon–Fri 01:00–04:00 and 06:00–10:00, weekends
  off-peak. Defaults cover DeepSeek on OpenCode Go, OpenCode Zen and the DeepSeek
  direct API; add rules for any other provider/model.
- **TUI agent cycle:** the Tab agent cycle may not update until the next prompt;
  selecting a model explicitly updates immediately.

## Evaluation

Set **Fake time** in Settings → Peak Badge (Desktop) or `/peak-badge` (TUI):

```text
2026-09-07T08:30:00Z   # peak
2026-09-07T12:00:00Z   # off-peak
```

Clear it to return to the real clock.

For a one-off TUI launch, the environment variable still overrides the shared
`fakeTime` setting in the TUI:

```sh
OPENCODE_PEAK_HOURS_FAKE_TIME=2026-09-07T08:30:00Z opencode   # peak
OPENCODE_PEAK_HOURS_FAKE_TIME=2026-09-07T12:00:00Z opencode   # off-peak
```

## Uninstall

```sh
opencode plugin remove opencode-peak-badge
```

Or remove the entry from `opencode.jsonc` / `cli.json`. Desktop only reads
`opencode.json(c)`. Server-stored settings remain in the plugin's KV; reset them
before removing the plugin if desired.

## Development

```sh
bun install
bun run typecheck   # server/TUI + gui/tsconfig.json
bun test            # core, settings, RPC/wire helpers, server and TUI tests
bun run build       # dist/tui.js, dist/server.js + declarations; gui/ stays source
bun run check:package
bun run check:tarball
```

The Desktop GUI is a zero-build Psychoscript folder: `gui/plugin.toml` and
`gui/init.tsx` are loaded directly by OpenCode 2.6+; there is no Vite step and no
`dist/gui-experimental.cjs`. The package exports the GUI through
`./gui-experimental` → `./gui/plugin.toml`.

Local development:

1. `bun run build` (TUI/server bundles + declarations).
2. Add the absolute repository directory to `opencode.json(c)` and reload, or
   iterate on the GUI directly with
   `opencode-desktop --plugin-dir /abs/path/to/opencode-peak-badge/gui --plugin-hot`.
3. If you changed `package.json` `exports`/the GUI target while an OpenCode
   background service is running, restart it (`opencode service restart`); see
   [Updating and service cache](#updating-and-service-cache).
4. Approve the Desktop trust prompt (`server-write`) once; each changed GUI file
   changes the trust hash and asks again.

OpenCode resolves a local plugin directory through `package.json` exports (`"."`
→ server, `./tui` → TUI, `./gui-experimental` → `gui/plugin.toml`); the root
`tui.tsx` is a dev-only re-export of `tui/index.tsx` for directory loading. A
TUI-only local entry has no server part, so it uses defaults and `/peak-badge`
cannot persist changes.

### Layout and shared pure kernel

The Desktop host reads, hashes and imports only files inside the manifest folder
(`gui/`). Pure logic used by both the Desktop GUI and the server/TUI therefore
lives in `gui/lib/` so there is one source of truth; `server/` and `tui/` import
it with relative paths. `gui/lib/` must stay pure: relative imports only, no
`node:*`/`bun:*`, `@opencode/*`, `effect`, `solid-js`, DOM or `process`/`Bun`
globals. `bun run check:package` enforces that rule.

- `gui/plugin.toml` — Psychoscript manifest (`id`, version synced with
  `package.json`, contract `1.21`, entry `init.tsx`, `capabilities =
  ["server-write"]`).
- `gui/init.tsx`, `gui/window.ts` — Desktop entry and wiring: services, sync,
  settings controller, badge slots, poller, refresh signals and disposal.
- `gui/contributions.ts`, `gui/constants.ts` — settings page, command and slot
  registrations plus shared IDs/titles/search entries.
- `gui/badge.ts`, `gui/badge-slots.tsx`, `gui/badge-view.tsx` — badge view
  resolution, the `session.header` / `window.bottom` renderers, theme palette,
  tinted pill/compact/text chip, timeline bar and rich tooltip with shared
  presentation. The tooltip stays outside `view.Memo` and wraps in a row so the
  host redeposits hover content and keeps its anchor key.
- `gui/icons/` — plugin-local SVG icons for the style segmented control.
- `gui/poller.ts` — tick and `task.delay`/`task.cancel` polling scheduler.
- `gui/settings-page.tsx` — Desktop Settings → Peak Badge controller and memo.
- `gui/settings-editors.ts` — `ctx.CreateEditor` bindings and window/model row
  editors with echo guards.
- `gui/settings-sections.tsx` — settings page section renderers (live preview,
  UTC timeline, style, appearance switches) and shared switch/field row helpers.
- `gui/settings-actions.ts` — copy/reveal/clear/reset/retry actions and toasts.
- `gui/settings-sync.ts` — Desktop `Server.RpcAsync`/`Server.OnEvent` sync:
  optimistic updates, debounce, echo guard, skipped-event refresh, per-server
  generation tokens.
- `gui/api.ts` — RPC/debug wrappers for the Desktop GUI.
- `gui/lib/core.ts` — pure rules, badge/subagent resolution and fake-time clock.
- `gui/lib/settings.ts` — shared settings model, defaults, validation and
  normalization.
- `gui/lib/contracts.ts` — pure settings/debug RPC schemas, ids and methods.
- `gui/lib/format.ts` — pure `formatBytes` and `DebugInfo`.
- `gui/lib/badge-display.ts` — pure tooltip/local-clock formatting, semantic
  badge colors, theme alpha tinting, timeline/schedule helpers and progress
  calculations.
- `gui/lib/rpc-wire.ts` — pure RPC response/event unwrapping and event-decision
  helpers.
- `server/index.ts` — server part: stores settings in `ctx.storage` and exposes
  `get`/`set`/`reset`/`version` plus the debug RPC.
- `server/rpc.ts`, `server/debug-rpc.ts` — host-bound `Rpc.define(...)` bindings
  of the pure contracts.
- `server/debug.ts` — server debug log file (rotation, private file modes).
- `tui/index.tsx` — TUI part (`id: peak-badge`), `/peak-badge` command, slots and
  timers.
- `tui/settings-dialog.ts` — TUI dialog editor.
- `tui/settings-client.ts`, `tui/debug-client.ts` — TUI RPC clients
  (`@opencode/client`).
- `tui/rpc.ts` — local TUI `Rpc.define(...)` bindings of the pure contracts.
- `version.ts` — shared server/TUI package version source.
- `scripts/build.ts` — Bun builds for TUI/server and declaration emission; the
  GUI ships as source.

The last legacy GUI release (`0.8.0`) and its `dist/gui-experimental.cjs` bundle
are frozen on npm for OpenCode `<2.6`; this repository does not maintain a Vite
or dual-GUI build.

Run the [pre-release checklist](CONTRIBUTING.md#pre-release-checklist) before
publishing.

## License

MIT — see [LICENSE](./LICENSE). Author: Hugo Batista
(<https://github.com/hugobatista>).
