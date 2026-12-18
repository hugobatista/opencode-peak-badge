// Pure RPC contract data shared by the server, TUI and Psychoscript Desktop
// GUI. This module stays dependency-free: host-bound `Rpc.define(...)` calls
// live in server/rpc.ts, server/debug-rpc.ts and tui/rpc.ts.

// JSON Schema keeps the contract dependency-free: every surface uses the same
// object, and the host validates every call and event. Unknown fields are
// rejected so a typo cannot silently store a setting the plugin does not
// understand.
const Settings = {
  type: "object",
  properties: {
    enabled: { type: "boolean" },
    models: { type: "array", items: { type: "string" } },
    windows: {
      type: "array",
      items: {
        type: "array",
        items: { type: "string" },
        minItems: 2,
        maxItems: 2,
      },
    },
    weekdaysOnly: { type: "boolean" },
    pollSeconds: { type: "string" },
    labelPeak: { type: "string" },
    labelOffPeak: { type: "string" },
    subagents: { type: "boolean" },
    alwaysShow: { type: "boolean" },
    style: { type: "string", enum: ["pill", "compact", "text"] },
    showModel: { type: "boolean" },
    showCountdown: { type: "boolean" },
    showRing: { type: "boolean" },
    pulse: { type: "boolean" },
    debug: { type: "boolean" },
    fakeTime: { type: "string" },
  },
  additionalProperties: false,
} as const

const Envelope = {
  type: "object",
  properties: { settings: Settings },
  required: ["settings"],
  additionalProperties: false,
} as const

const VersionOutput = {
  type: "object",
  properties: { version: { type: "string" } },
  required: ["version"],
  additionalProperties: false,
} as const

const Empty = { type: "object", additionalProperties: false } as const

/**
 * The shared settings RPC. `get` returns the defaults when nothing is stored;
 * `set` replaces the full object; `reset` removes the stored value; `version`
 * reports the installed package version for the Desktop About section.
 * `updated` reaches every open TUI and Desktop window so all badges follow
 * the change.
 */
export const settingsContract = {
  id: "peak-badge.settings",
  methods: {
    get: { input: Empty, output: Envelope },
    set: { input: Envelope, output: Envelope },
    reset: { input: Empty, output: Envelope },
    version: { input: Empty, output: VersionOutput },
  },
  events: {
    updated: { schema: Envelope },
  },
} as const

const DebugWrite = {
  type: "object",
  properties: {
    level: { type: "string", enum: ["debug", "warn", "error"] },
    message: { type: "string" },
    details: { type: "string" },
  },
  required: ["level", "message"],
  additionalProperties: false,
} as const

const DebugInfoOutput = {
  type: "object",
  properties: {
    path: { type: "string" },
    bytes: { type: "number" },
  },
  required: ["path", "bytes"],
  additionalProperties: false,
} as const

/**
 * The shared debug contract: every surface reports lines to the server, which
 * owns the log file, and the settings page reads its path and clears it.
 */
export const debugContract = {
  id: "peak-badge.debug",
  methods: {
    info: { input: Empty, output: DebugInfoOutput },
    write: { input: DebugWrite, output: Empty },
    clear: { input: Empty, output: Empty },
  },
  events: {},
} as const
