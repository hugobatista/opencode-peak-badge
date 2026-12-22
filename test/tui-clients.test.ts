import { describe, expect, test } from "bun:test"
import type { OpenCodeClient } from "@opencode/client"
import { errorMessage } from "../gui/lib/errors"
import { sanitizeSettings } from "../gui/lib/settings"
import { createDebugClient } from "../tui/debug-client"
import { createSettingsSync } from "../tui/settings-client"

type RpcCall = { method: string; args: unknown[] }

function fakeClient(overrides: Record<string, (...args: unknown[]) => Promise<unknown>> = {}) {
  const calls: RpcCall[] = []
  const defaults: Record<string, (...args: unknown[]) => Promise<unknown>> = {
    get: async () => ({ settings: sanitizeSettings(undefined) }),
    set: async () => ({ settings: sanitizeSettings(undefined) }),
    reset: async () => ({ settings: sanitizeSettings(undefined) }),
    write: async () => ({}),
    info: async () => ({ path: "/tmp/peak-badge/debug.log", bytes: 12 }),
    clear: async () => ({}),
  }
  const methods: Record<string, (...args: unknown[]) => Promise<unknown>> = {}
  for (const [method, fallback] of Object.entries(defaults)) {
    const override = overrides[method]
    methods[method] = async (...args: unknown[]) => {
      calls.push({ method, args })
      return override ? override(...args) : fallback()
    }
  }
  const rpc = { ...methods, events: { on: () => () => {} } }
  const client = { rpc: () => rpc } as unknown as OpenCodeClient
  return { client, calls }
}

describe("TUI RPC clients", () => {
  test("settings sync passes location on get, set and reset", async () => {
    const fake = fakeClient()
    const sync = createSettingsSync({
      client: () => fake.client,
      location: () => ({ directory: "/workspace" }),
      set: () => {},
    })
    await sync.refresh()
    await sync.save(sanitizeSettings(undefined))
    await sync.reset()
    expect(fake.calls.map((call) => call.method)).toEqual(["get", "set", "reset"])
    for (const call of fake.calls) {
      expect(call.args).toHaveLength(2)
      expect(call.args[1]).toEqual({ location: { directory: "/workspace" } })
    }
  })

  test("settings sync formats plain object rejections", async () => {
    let getCalls = 0
    const fake = fakeClient({
      get: async () => {
        getCalls += 1
        if (getCalls === 1) throw { type: "rpc", message: "settings unavailable" }
        return { settings: sanitizeSettings(undefined) }
      },
      set: async () => {
        throw { type: "rpc", message: "write failed" }
      },
    })
    const loadErrors: string[] = []
    const saveErrors: string[] = []
    const sync = createSettingsSync({
      client: () => fake.client,
      set: () => {},
      onLoadError: (message) => loadErrors.push(message),
      onSaveError: (message) => saveErrors.push(message),
    })
    await sync.refresh()
    await sync.save(sanitizeSettings(undefined))
    expect(loadErrors).toEqual(["settings unavailable"])
    expect(saveErrors).toEqual(["write failed"])
  })

  test("debug client passes location and formats object errors", async () => {
    const fake = fakeClient()
    const debug = createDebugClient(() => fake.client, () => ({ directory: "/workspace" }))
    const original = console.error
    console.error = () => {}
    try {
      debug.error("failed", { type: "rpc", message: "boom" })
    } finally {
      console.error = original
    }
    await debug.info()
    await debug.clear()
    expect(fake.calls.map((call) => call.method)).toEqual(["write", "info", "clear"])
    for (const call of fake.calls) {
      expect(call.args).toHaveLength(2)
      expect(call.args[1]).toEqual({ location: { directory: "/workspace" } })
    }
    expect(fake.calls[0]?.args[0]).toEqual({
      level: "error",
      message: "failed",
      details: JSON.stringify({ error: "boom" }),
    })
  })

  test("errorMessage handles Error, object rejections and fallbacks", () => {
    expect(errorMessage(new Error("real error"))).toBe("real error")
    expect(errorMessage({ type: "rpc", message: "object error" })).toBe("object error")
    expect(errorMessage("plain")).toBe("plain")
  })
})
