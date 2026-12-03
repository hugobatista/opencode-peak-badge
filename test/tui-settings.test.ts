import { describe, expect, test } from "bun:test"
import type { Context } from "@opencode/plugin/tui/context"
import { sanitizeSettings, type PeakBadgeSettings } from "../src/settings"
import { openPeakBadgeSettings, type SettingsDialogState } from "../src/tui-settings"

type Responses = {
  selects: Array<string | number | undefined>
  prompts: Array<string | undefined>
  confirms: Array<boolean | undefined>
}

function harness(settings: Partial<PeakBadgeSettings> = {}) {
  let current = sanitizeSettings(settings)
  const saves: PeakBadgeSettings[] = []
  const alerts: unknown[] = []
  const responses: Responses = { selects: [], prompts: [], confirms: [] }

  const state: SettingsDialogState = {
    settings: () => current,
    save: async (next) => {
      current = sanitizeSettings(next)
      saves.push(current)
    },
    reset: async () => {
      current = sanitizeSettings(undefined)
    },
  }

  const ctx = {
    ui: {
      dialog: {
        select: async () => responses.selects.shift() as never,
        prompt: async () => responses.prompts.shift(),
        confirm: async () => responses.confirms.shift(),
        alert: async (options: unknown) => {
          alerts.push(options)
        },
      },
    },
  } as unknown as Context

  return { ctx, state, responses, saves, alerts, current: () => current }
}

describe("TUI settings dialog", () => {
  test("edits a text setting", async () => {
    const h = harness()
    h.responses.selects.push("labelPeak", "done")
    h.responses.prompts.push("[HOT]")
    await openPeakBadgeSettings(h.ctx, h.state)
    expect(h.current().labelPeak).toBe("[HOT]")
    expect(h.saves).toHaveLength(1)
  })

  test("toggles a boolean setting", async () => {
    const h = harness()
    h.responses.selects.push("weekdaysOnly", "done")
    await openPeakBadgeSettings(h.ctx, h.state)
    expect(h.current().weekdaysOnly).toBe(false)
    expect(h.saves).toHaveLength(1)
  })

  test("adds a window and returns to the main menu", async () => {
    const h = harness()
    h.responses.selects.push("windows", "add", undefined, "done")
    h.responses.prompts.push("09:00", "11:00")
    await openPeakBadgeSettings(h.ctx, h.state)
    expect(h.current().windows).toContainEqual(["09:00", "11:00"])
    expect(h.saves).toHaveLength(1)
  })

  test("rejects an invalid window", async () => {
    const h = harness()
    const before = h.current().windows
    h.responses.selects.push("windows", "add", undefined, "done")
    h.responses.prompts.push("25:00", "11:00")
    await openPeakBadgeSettings(h.ctx, h.state)
    expect(h.alerts).toHaveLength(1)
    expect(h.current().windows).toEqual(before)
    expect(h.saves).toHaveLength(0)
  })

  test("removes a window", async () => {
    const h = harness()
    const before = h.current().windows
    h.responses.selects.push("windows", "remove", 0, undefined, "done")
    await openPeakBadgeSettings(h.ctx, h.state)
    expect(h.current().windows).toEqual(before.slice(1))
    expect(h.current().windows).toHaveLength(before.length - 1)
  })

  test("adds a model", async () => {
    const h = harness()
    h.responses.selects.push("models", "add", undefined, "done")
    h.responses.prompts.push("acme/model")
    await openPeakBadgeSettings(h.ctx, h.state)
    expect(h.current().models).toContain("acme/model")
  })

  test("rejects an invalid model", async () => {
    const h = harness()
    const before = h.current().models
    h.responses.selects.push("models", "add", undefined, "done")
    h.responses.prompts.push("re:[")
    await openPeakBadgeSettings(h.ctx, h.state)
    expect(h.alerts).toHaveLength(1)
    expect(h.current().models).toEqual(before)
  })

  test("resets after confirmation", async () => {
    const h = harness({ labelPeak: "[HOT]" })
    h.responses.selects.push("reset", "done")
    h.responses.confirms.push(true)
    await openPeakBadgeSettings(h.ctx, h.state)
    expect(h.current()).toEqual(sanitizeSettings(undefined))
  })

  test("cancelling reset leaves the settings", async () => {
    const h = harness({ labelPeak: "[HOT]" })
    h.responses.selects.push("reset", "done")
    h.responses.confirms.push(false)
    await openPeakBadgeSettings(h.ctx, h.state)
    expect(h.current().labelPeak).toBe("[HOT]")
  })
})
