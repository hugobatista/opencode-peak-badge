import { Rpc } from "@opencode/plugin/rpc"

// JSON Schema keeps the RPC definition dependency-free and portable: both the
// server and the clients use the same object, and the host validates every
// call and event. Unknown fields are rejected so a typo cannot silently store
// a setting the plugin does not understand.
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
    showModel: { type: "boolean" },
    showCountdown: { type: "boolean" },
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

const Empty = { type: "object", additionalProperties: false } as const

/**
 * The shared settings RPC. `get` returns the defaults when nothing is stored;
 * `set` replaces the full object; `reset` removes the stored value. `updated`
 * reaches every open TUI and desktop window so both badges follow the change.
 */
export const PeakBadgeSettingsRpc = Rpc.define({
  id: "peak-badge.settings",
  methods: {
    get: { input: Empty, output: Envelope },
    set: { input: Envelope, output: Envelope },
    reset: { input: Empty, output: Envelope },
  },
  events: {
    updated: { schema: Envelope },
  },
})
