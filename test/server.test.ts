import { describe, expect, test } from "bun:test"
import { JsonSchema, Schema, SchemaRepresentation } from "effect"
import { debugContract, settingsContract } from "../gui/lib/contracts"
import { PeakBadgeSettingsRpc } from "../server/rpc"
import { DEFAULT_SETTINGS, type PeakBadgeSettings } from "../gui/lib/settings"
import { unwrapRpcResponse, extractSettingsEnvelope, decideIncomingSettings } from "../gui/lib/rpc-wire"
import { PLUGIN_VERSION } from "../version"

const mod = await import("../server/index")

type Handler = (input: unknown) => Promise<unknown>

describe("settings RPC schemas", () => {
  test("accept the settings envelope", () => {
    const codec = Schema.make<Schema.Codec<unknown>>(
      SchemaRepresentation.fromJsonSchemaDocument(
        JsonSchema.fromSchemaDraft2020_12(PeakBadgeSettingsRpc.methods.set.input),
      ).ast,
    )
    const decoded = Schema.decodeUnknownSync(codec)({ settings: DEFAULT_SETTINGS }) as {
      settings: PeakBadgeSettings
    }
    expect(decoded.settings).toEqual(DEFAULT_SETTINGS)

    const encoded = Schema.encodeSync(codec)(decoded) as { settings: PeakBadgeSettings }
    expect(encoded.settings).toEqual(DEFAULT_SETTINGS)
  })
})

describe("pure RPC contracts", () => {
  test("settings and debug contracts share the expected ids and methods", () => {
    expect(settingsContract.id).toBe("peak-badge.settings")
    expect(Object.keys(settingsContract.methods)).toEqual(["get", "set", "reset", "version"])
    expect(settingsContract.events.updated).toBeDefined()
    expect(debugContract.id).toBe("peak-badge.debug")
    expect(Object.keys(debugContract.methods)).toEqual(["info", "write", "clear"])
    expect(PeakBadgeSettingsRpc.methods.version).toBeDefined()
  })
})

describe("server settings RPC", () => {
  test("get, set, reset and version share one stored object and emit updates", async () => {
    let stored: unknown
    let emitted: { name: string; data: unknown } | undefined
    const registrations = new Map<string, { get: Handler; set: Handler; reset: Handler; version: Handler }>()

    const ctx = {
      storage: {
        get: async (key: string) => (key === "settings" ? stored : undefined),
        set: async (key: string, value: unknown) => {
          if (key === "settings") stored = value
        },
        remove: async (key: string) => {
          if (key === "settings") stored = undefined
        },
      },
      rpc: {
        register: async (definition: { id: string }, value: unknown) => {
          registrations.set(definition.id, value as { get: Handler; set: Handler; reset: Handler; version: Handler })
          return {
            events: {
              emit: async (name: string, data: unknown) => {
                emitted = { name, data }
              },
            },
          }
        },
      },
    }

    await mod.default.setup(ctx as never)
    const handlers = registrations.get("peak-badge.settings")
    expect(handlers).toBeDefined()

    expect(await handlers!.get({})).toEqual({ settings: DEFAULT_SETTINGS })
    expect(stored).toBeUndefined()

    const next: PeakBadgeSettings = { ...DEFAULT_SETTINGS, labelPeak: "[HOT]" }
    expect(await handlers!.set({ settings: next })).toEqual({ settings: next })
    expect(stored).toEqual(next)
    expect(emitted).toEqual({ name: "updated", data: { settings: next } })

    const partial = await handlers!.set({ settings: { labelPeak: 42, models: [] } })
    expect(partial).toEqual({ settings: { ...DEFAULT_SETTINGS, models: [] } })
    expect(stored).toEqual({ ...DEFAULT_SETTINGS, models: [] })

    expect(await handlers!.reset({})).toEqual({ settings: DEFAULT_SETTINGS })
    expect(stored).toBeUndefined()
    expect(emitted).toEqual({ name: "updated", data: { settings: DEFAULT_SETTINGS } })

    expect(await handlers!.version({})).toEqual({ version: PLUGIN_VERSION })
  })
})

describe("RPC wire helpers", () => {
  test("unwraps output, data.output and direct JSON responses", () => {
    expect(unwrapRpcResponse({ ok: true, json: { output: { version: "1" } } })).toEqual({ version: "1" })
    expect(
      unwrapRpcResponse({ ok: true, json: { data: { output: { settings: DEFAULT_SETTINGS } } } }),
    ).toEqual({ settings: DEFAULT_SETTINGS })
    expect(unwrapRpcResponse({ ok: true, json: { settings: DEFAULT_SETTINGS } })).toEqual({
      settings: DEFAULT_SETTINGS,
    })
  })

  test("rejects failed responses with the server error", () => {
    expect(() => unwrapRpcResponse({ ok: false, status: 500, error: "boom" })).toThrow("boom")
    expect(() => unwrapRpcResponse({ ok: false, status: 503 })).toThrow("HTTP 503")
  })

  test("extracts settings from flat and nested event payloads", () => {
    expect(extractSettingsEnvelope({ settings: DEFAULT_SETTINGS })).toEqual({
      settings: DEFAULT_SETTINGS,
    })
    expect(extractSettingsEnvelope({ data: { settings: DEFAULT_SETTINGS } })).toEqual({
      settings: DEFAULT_SETTINGS,
    })
    expect(extractSettingsEnvelope({ data: { output: { settings: DEFAULT_SETTINGS } } })).toEqual({
      settings: DEFAULT_SETTINGS,
    })
    expect(extractSettingsEnvelope({ data: {} })).toBeUndefined()
  })

  test("echoes are ignored, remote changes defer while busy, otherwise apply", () => {
    expect(decideIncomingSettings(DEFAULT_SETTINGS, DEFAULT_SETTINGS, false)).toBe("ignore")
    expect(decideIncomingSettings(DEFAULT_SETTINGS, DEFAULT_SETTINGS, true)).toBe("ignore")
    expect(decideIncomingSettings({ ...DEFAULT_SETTINGS, labelPeak: "[HOT]" }, DEFAULT_SETTINGS, true)).toBe(
      "defer",
    )
    expect(decideIncomingSettings({ ...DEFAULT_SETTINGS, labelPeak: "[HOT]" }, DEFAULT_SETTINGS, false)).toBe(
      "apply",
    )
  })
})
