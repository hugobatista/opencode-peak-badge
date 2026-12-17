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
- Desktop: header chip for the session (`session.header`), status strip on Home
  (`window.bottom`) and a **Settings → Peak Badge** page. Hovering the badge
  shows when the peak state changes next, in local time.
- Shared settings: the TUI and Desktop read and write the same server-stored
  object; an edit in either client updates the other.
- Provider-agnostic; built-in rules cover DeepSeek models.
- Tracks running subagent sessions; if any is peak, the parent shows `[PEAK]`.
- Optional countdown suffix in the badge (e.g. `[PEAK] 2h15`) showing the time
  remaining until the next peak/off-peak change. Off by default; enable
  `showCountdown` in Settings or `/peak-badge`.
- Configurable models, UTC windows, labels, polling and fallback (`alwaysShow`).

## Requirements

- **OpenCode 2.4.2 or newer.** The TUI and Desktop use the V2 plugin API; the
  desktop GUI requires 2.4.2+ and targets 2.4.2. The GUI plugin API is experimental.
- **Bun** for development.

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
package update may need a client restart (Desktop loads the GUI bundle from the
installed package).

Verify with a tracked model (for example `opencode-go/deepseek-v4-flash`): the TUI
footer badge, or the Desktop header chip. To force a state, see
[Evaluation](#evaluation).

### Desktop surfaces

- **Session:** `session.header` chip next to the context indicator. The active
  timeline uses `composer.model()`; a cached hidden timeline uses the committed
  model. Compact headers show the icon only. The exact order relative to native
  header actions is host-controlled; `order` only sorts plugin contributions.
- **Home / draft:** `window.bottom` strip shown while no session is routed. It
  uses `client.model.default()`. The Desktop keeps the Home/draft model choice in
  local storage that plugins cannot read, so the strip may differ from the picker
  until the first prompt starts a session; after that, the session chip is
  authoritative.
- **Tooltip:** hovering the session chip or Home strip shows the next change in
  your local clock, for example `Peak until 10:00` or
  `Off-peak until Mon 01:00`. Without a predictable change it shows just
  `Peak` / `Off-peak`.
- The peak state is orange on both surfaces. The shade follows the active
  light/dark theme so the label keeps AA contrast on the default surfaces.
- The parent session chip aggregates running subagents. A subagent's own header
  follows that subagent's model.
- **Settings → Peak Badge** edits the shared settings.
- Settings → Extensions → Plugins can disable the GUI.

![Desktop session with the peak badge](docs/demo-desktop-session.png)

### OpenCode V1 (legacy)

`0.3.0` is the last V1-compatible release; npm `latest` is V2. Pin it:

```sh
opencode plugin opencode-peak-badge@opencode-v1 --global
```

Or in `~/.config/opencode/tui.json`:

```jsonc
{ "plugin": ["opencode-peak-badge@opencode-v1"] }
```

## Settings

Settings live on the server in the plugin's storage (KV) and are shared by every
TUI and Desktop window connected to that server. Changes apply live: a save in
the Desktop updates the TUI badge, and a save in the TUI updates the Desktop.

- **Desktop:** Settings → Peak Badge.
- **TUI:** command palette → **Peak Badge settings**, or `/peak-badge`
  (`/peakbadge` also works).

The TUI has no plugin settings page in its native Settings screen; the command
opens the host's select/prompt/confirm dialogs. Both editors change the same
object. Both show the installed plugin version in their **About** entry. When the plugin is disabled, only **General → Enabled** and **About** remain; enable it to edit the other settings.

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
| `showModel` | `false` | Append the detected `provider/model` to the badge. |
| `showCountdown` | `false` | Append the time remaining until the next peak/off-peak change to the badge (e.g. `2h15`). Off by default. |
| `debug` | `false` | Write `[peak-badge]` diagnostic lines to the plugin log file on the server. |
| `fakeTime` | unset | Fixed ISO timestamp for testing. Empty uses the real clock. |

**Reset settings** restores this table for both surfaces.

### Debug log

**Debug logging** writes badge resolution, settings changes and errors to a
per-user file. It never includes prompts, command output, tokens or credentials.

- Linux: `$XDG_STATE_HOME/opencode/peak-badge/debug.log`, falling back to
  `~/.local/state/opencode/peak-badge/debug.log`.
- macOS: `~/Library/Application Support/opencode/peak-badge/debug.log`.
- Windows: `%LOCALAPPDATA%\opencode\peak-badge\debug.log`.

The file is capped at 1 MiB and rotated to `debug.log.1`. The Desktop **Debug**
section shows its server-side path and can copy, reveal or clear it; the TUI
dialog shows the same path and can clear it. Errors are written even when debug
logging is off.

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

## Behavior

- **TUI model source:** committed session model, plus the uncommitted picker
  selection from `$XDG_STATE_HOME/opencode/model.json`. A committed model wins;
  Home uses the pick, then `client.model.default()`.
- **Desktop draft model:** not exposed to plugins. Until the first prompt starts
  a session, the Home strip uses `client.model.default()`, which can differ from
  the model chosen in the Home/draft picker.
- **Subagents:** running descendants from `data.session.family()`; peak wins.
  Setting `subagents` to false ignores them; `alwaysShow` only affects the main
  model.
- **Countdown:** optional suffix showing the time remaining until the next
  peak/off-peak transition, e.g. `[PEAK] 2h15` means peak ends in 2 hours
  15 minutes and `[OFF-PEAK] 45m` means peak starts in 45 minutes. The TUI has
  no tooltip, so this suffix is how TUI users can see the remaining time. It is
  **off by default**; enable **Show countdown in badge** in Desktop Settings →
  Peak Badge or TUI `/peak-badge`. Formats are `<1m`, `45m`, `2h15`, and
  `1d 4h` (minutes are dropped once days show). It follows the same contributing
  rules as the tooltip, refreshes on `pollSeconds`, and is omitted when there is
  no predictable change (for example `windows: []`).
- **Tooltips:** Desktop only. The next transition is computed from every
  contributing rule (main model and subagents), so the tooltip can show a time
  later than one model's own window end.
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
bun run typecheck   # TUI + GUI TypeScript configs
bun test            # core, settings, server RPC and mocked TUI tests
bun run build       # dist/tui.js, dist/server.js, dist/gui-experimental.cjs
```

Local development: build, add the absolute repository directory to
`opencode.json(c)`, then reload. A local directory with `name` and `exports`
resolves `./tui`, `.` (server) and `./gui-experimental`; Desktop needs
`dist/gui-experimental.cjs`. A TUI-only local entry has no server part, so it
uses the defaults and the `/peak-badge` editor cannot persist changes.

- `src/core.ts` — pure rules, badge/subagent resolution and the fake-time clock.
- `src/settings.ts` — shared settings model, defaults, validation and normalization.
- `src/rpc.ts` — RPC contract between the server and both clients.
- `src/server.ts` — server part: stores settings and exposes `get`/`set`/`reset`.
- `src/index.tsx` — TUI part (`id: peak-badge`) and `/peak-badge` command.
- `src/tui-settings.ts` — TUI dialog editor.
- `src/gui.tsx` — Desktop part (`session.header` chip + `window.bottom` + settings page).
- `src/settings-page.tsx` — Desktop settings page.
- `scripts/build.ts` — TUI and server bundles; `vite.config.ts` — GUI CJS bundle.

Run the [pre-release checklist](CONTRIBUTING.md#pre-release-checklist) before
publishing.

## License

MIT — see [LICENSE](./LICENSE). Author: Hugo Batista
(<https://github.com/hugobatista>).
