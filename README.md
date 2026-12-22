# opencode-peak-badge

[![GitHub Tag](https://img.shields.io/github/v/tag/hugobatista/opencode-peak-badge?logo=github&label=latest)](https://go.hugobatista.com/gh/opencode-peak-badge/releases)
[![CI](https://img.shields.io/github/actions/workflow/status/hugobatista/opencode-peak-badge/ci.yml?label=CI)](https://go.hugobatista.com/gh/opencode-peak-badge/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/opencode-peak-badge.svg)](https://www.npmjs.com/package/opencode-peak-badge)
[![Check my other OpenCode addons](https://img.shields.io/badge/Check_my_other-OpenCode_addons-1f6feb?logo=opencode&logoColor=white)](https://github.com/stars/hugobatista/lists/my-opencode-addons)

`[PEAK]` / `[OFF-PEAK]` badge for OpenCode TUI and Desktop. It follows the active
model's UTC peak-hour rules (running subagents count; peak wins). Settings live
on the plugin's server and are shared live between TUI and Desktop.

![TUI with the peak badge](docs/demo-peak.png)

## Features

- **TUI:** session and Home footer badges plus `/peak-badge` settings.
- **Desktop 2.6+:** theme-aware header pill, Home status strip, rich hover
  tooltip (model, 24 h UTC timeline, next change in local and UTC time, remaining
  time) and **Settings → Peak Badge** with live preview and timeline.
- **Appearance:** Peak amber-tinted pill, quiet Off-peak; Pill / Compact / Text
  only styles; optional progress ring, countdown metric and peak pulse.
- **Shared settings:** TUI and Desktop edit the same server-stored object live.
- **Provider-agnostic:** DeepSeek rules built in; configurable models, windows,
  labels, polling and fallback (`alwaysShow`).

## Requirements

- **OpenCode 2.6.0+** (plugin + zero-build Psychoscript Desktop GUI).
- **Bun** for development.

| OpenCode | Plugin release | GUI |
|---|---|---|
| 1.x | `0.3.0` (frozen) | legacy V1 TUI |
| 2.4.4 – 2.5.x | `0.8.0` (frozen, exact pin) | legacy Solid/Vite GUI |
| 2.6.x+ | `0.9.0`+ | zero-build Psychoscript `gui/` |

No dual GUI: `0.9.0` requires OpenCode `>=2.6.0`; `0.8.0` is the last release for older versions.

## Install

```sh
opencode plugin add opencode-peak-badge
```

Or manually in `opencode.json(c)` (not only `cli.json`; shared settings need the server part):

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": ["opencode-peak-badge"]
}
```

Keep the entry as a string; the old object with `options` is not read. Edit
settings in the app. On first GUI launch approve the trust prompt.

### Permissions and trust

`gui/plugin.toml` requests only `server-write`, used for the plugin's
`peak-badge.settings` (`get`/`set`/`reset`/`version`) and `peak-badge.debug`
(`info`/`clear`) RPCs and live settings updates. No workspace writes, process
spawn, network access, terminal, secrets, embeds, extra windows, microphone,
clipboard reads or power control. Approval ties to the SHA-256 hash of `gui/`;
changed GUI files ask again. Disable in **Settings → Extensions → Plugins** or run
`opencode plugin remove opencode-peak-badge`.

### Updating and service cache

After an update that changes `exports` or the GUI target — especially from the
legacy 2.5 package to `0.9.0` — restart the background service:

```sh
opencode service restart
```

Or fully stop/start the app; restarting only the Desktop window is not enough.
Stale caches show no GUI/settings page and logs mention `ignoring invalid
./gui-experimental export` or `Unsupported ./gui-experimental target`. Editing
`gui/` source alone only needs trust approval again.

### Desktop surfaces

- **Session (`session.header`):** pill for the active session model; compact
  headers show only the indicator (or label for Text only).
- **Home / draft (`window.bottom`):** strip while no session is routed, following
  the draft composer model; wide strips add next-change summary, mini UTC
  timeline and UTC clock.
- **Tooltip:** state, model, 24 h UTC peak-window timeline, next change in local
  and UTC time (e.g. `11:00 local · 10:00 UTC`), remaining time and footer
  (weekdays only, window count); `None` when no change is predictable.
- **Appearance:** Pill (tinted capsule in peak), Compact (indicator + text) or
  Text only. With countdown on, `ui.progressCircle` shows elapsed share of the
  current segment and the countdown uses `ui.metric`; with countdown off the peak
  dot can pulse. Colors follow theme tokens; motion respects reduced-motion.
- **Subagents:** a running peak subagent makes the parent badge peak.
- **Settings:** live preview, 24 h UTC timeline, style picker, ring/pulse switches.

![Desktop session with the peak badge and rich tooltip](docs/demo-desktop-session.png)

![Desktop Home strip with the peak badge and rich tooltip](docs/demo-desktop-home.png)

### Legacy versions

- **OpenCode V1:** pin `opencode-peak-badge@opencode-v1` (`0.3.0`).
- **OpenCode 2.4.4–2.5.x:** pin `opencode-peak-badge@0.8.0` (last Solid/Vite GUI).

## Settings

Stored per server in plugin KV; edits apply live to every connected TUI and
Desktop window. Open **Settings → Peak Badge** (Desktop) or run `/peak-badge`
(TUI; command palette → **Peak Badge settings**). Both show the version in
**About**; when disabled only **Enabled** and **About** remain.

![Desktop Settings → Peak Badge page](docs/demo-desktop-settings.png)

### Defaults

| Setting | Default | Description |
|---|---|---|
| `enabled` | `true` | Show badge and poll for state. |
| `models` | DeepSeek patterns | One rule per line: exact `provider/model`, `re:<regex>`, or JSON object with `id`/`pattern` and optional `windows`/`weekdaysOnly`. Empty tracks nothing. |
| `windows` | `01:00–04:00`, `06:00–10:00` UTC | Peak windows `["HH:MM","HH:MM"]`, half-open; end ≤ start wraps midnight. |
| `weekdaysOnly` | `true` | Weekends always off-peak. |
| `pollSeconds` | `10` | Recompute interval, minimum 1. |
| `labelPeak` | `"[PEAK]"` | Peak label. |
| `labelOffPeak` | `"[OFF-PEAK]"` | Off-peak label. |
| `subagents` | `true` | Include running subagents; peak wins. |
| `alwaysShow` | `false` | Show unmatched main models using top-level windows. |
| `style` | `"pill"` | Desktop appearance: `pill`, `compact` or `text`. |
| `showModel` | `false` | Append detected `provider/model`. |
| `showCountdown` | `false` | Append time to next change (e.g. `2h15`). |
| `showRing` | `true` | Desktop: elapsed-window ring when countdown is on. |
| `pulse` | `true` | Desktop: pulse peak dot when no ring (off with reduced motion). |
| `debug` | `false` | Write `[peak-badge]` diagnostics to server log. |
| `fakeTime` | unset | Fixed ISO timestamp for testing. |

**Reset settings** restores this table for both surfaces.

### Debug log

`opencode/peak-badge/debug.log` under the OS state dir (`$XDG_STATE_HOME` or
`~/.local/state` on Linux; `~/Library/Application Support` on macOS;
`%LOCALAPPDATA%` on Windows). Capped at 1 MiB, rotates to `debug.log.1`; never
logs prompts, output, tokens or credentials. Desktop Debug rows show the path and
copy/reveal/clear it; the TUI dialog shows the path and clears it.

### Model matching

- Exact `provider/model` and `re:<pattern>` regex match case-insensitively; JSON
  objects can override `windows`/`weekdaysOnly`. Exact beats pattern; first match
  wins; invalid patterns are ignored (escape backslashes inside JSON).
- Raw lines, e.g.:

```text
opencode-go/deepseek-v4-flash
re:^opencode/deepseek
{"pattern":"^my-provider/.*$","windows":[["09:00","17:00"]],"weekdaysOnly":false}
```

### Scope

- Settings are per server. On OpenCode 2.6.7+ the GUI is served by the active
  server: Desktop reads local-path plugins from its local sidecar and
  server-delivered plugins from the active remote server, and OpenCode Web
  loads the page server's copy. On 2.6.0 to 2.6.6 only the local sidecar loads
  the GUI, so remote sessions show a connection warning and use defaults.
- Server-delivered GUI plugins are isolated per originating server (trust,
  settings, RPC/events and sessions). A hub/page-server plugin stays mounted
  while another server is active but is confined to the hub; install the plugin
  on each server where you want the badge. Local-path plugins in Desktop's
  local `opencode.json(c)` keep access across the window's servers. The GUI
  never uses `{ server: "*" }` event filters; the 2.6.7 host rejects wildcard
  subscriptions for server-delivered plugins.
- Uninstalling leaves KV settings; reset them first for a clean slate.
- If the server is unreachable, clients keep last settings/defaults; Desktop shows
  a connection warning with Retry.

### Breaking changes

- **0.6.0:** `options` in `opencode.json(c)` are no longer read; `fakeTime` is a
  setting (TUI tests can use `OPENCODE_PEAK_HOURS_FAKE_TIME`).
- **0.7.0:** old `debug` (show model) renamed `showModel` and migrated; `debug`
  now controls logging.
- **0.9.0:** legacy Solid/Vite GUI replaced by `gui/` requiring OpenCode 2.6+;
  settings shape preserved; GUI uses host controls and theme tokens.

## Behavior

- **Model source:** TUI uses committed session model, then picker `model.json`,
  then Home default. Desktop header uses composer model when timeline is visible,
  else session model; Home/draft uses draft composer model.
- **Subagents:** running descendants from host `Sessions`; peak wins.
  `subagents: false` ignores them; `alwaysShow` affects only the main model.
- **Countdown:** optional suffix (`[PEAK] 2h15`; formats `<1m`, `45m`, `2h15`,
  `1d 4h`), off by default and omitted when no predictable change exists.
- **Tooltips:** computed from every contributing rule; timeline is UTC matching
  configured windows; plain fallback text names next transition in local time.
- **Appearance:** `style`, `showRing`, `pulse` are Desktop-only; ring is
  `(now - since) / (until - since)` of the aggregate segment.
- **Peak hours:** Mon–Fri 01:00–04:00 and 06:00–10:00 UTC, weekends off-peak;
  built-in rules cover DeepSeek on OpenCode Go, Zen and DeepSeek direct.

## Evaluation

Set **Fake time** in Settings → Peak Badge or `/peak-badge`:

```text
2026-09-07T08:30:00Z   # peak
2026-09-07T12:00:00Z   # off-peak
```

Clear it for the real clock. TUI one-off:
`OPENCODE_PEAK_HOURS_FAKE_TIME=2026-09-07T08:30:00Z opencode`.

## Uninstall

`opencode plugin remove opencode-peak-badge` (or remove it from `opencode.json(c)`).
Server KV settings remain; reset them first if desired.

## Development

```sh
bun install
bun run typecheck   # server/TUI + gui/tsconfig.json
bun test            # core, settings, RPC, server, TUI tests
bun run build       # dist/tui.js, dist/server.js + declarations
bun run check:package && bun run check:tarball
```

The Desktop GUI loads directly from `gui/` (`plugin.toml` + `init.tsx`), with no
Vite step. For local GUI work use `opencode-desktop --plugin-dir
/abs/path/opencode-peak-badge/gui --plugin-hot` or add the repo path to
`opencode.json(c)`; restart the service if exports/GUI targets changed, and
approve trust again after GUI edits.

Shared pure logic lives in `gui/lib/` (relative imports only; no Node/Bun/DOM,
host SDKs, `solid-js` or `effect`) so Desktop, server and TUI use one source of
truth; `check:package` enforces it. Folders: `gui/` Desktop, `server/` RPC/
storage/debug, `tui/` TUI, `test/` tests, `scripts/` build/checks. See
[CONTRIBUTING.md](CONTRIBUTING.md) for release checks and details.

## License

MIT — see [LICENSE](./LICENSE). Author: Hugo Batista
(<https://github.com/hugobatista>).
