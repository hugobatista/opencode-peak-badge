import { describe, expect, test } from "bun:test"
import { JsonSchema, Schema, SchemaRepresentation } from "effect"
import { PeakBadgeSettingsRpc } from "../src/rpc"
import { DEFAULT_SETTINGS, type PeakBadgeSettings } from "../src/settings"

const mod = await import("../src/server")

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

describe("server settings RPC", () => {
  test("get, set and reset share one stored object and emit updates", async () => {
    let stored: unknown
    let emitted: { name: string; data: unknown } | undefined
    const registrations = new Map<string, { get: Handler; set: Handler; reset: Handler }>()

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
          registrations.set(definition.id, value as { get: Handler; set: Handler; reset: Handler })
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
  })
})
