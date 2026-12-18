import { describe, expect, test } from "bun:test"
import type { Context } from "@opencode/plugin/tui/context"
import type { DebugInfo } from "../gui/lib/format"
import { sanitizeSettings, type PeakBadgeSettings } from "../gui/lib/settings"
import { openPeakBadgeSettings, type SettingsDialogState } from "../tui/settings-dialog"
import { PLUGIN_VERSION } from "../version"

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
  const menus: unknown[][] = []
  let cleared = 0
  const debugInfo: DebugInfo = { path: "/tmp/peak-badge/debug.log", bytes: 2048 }

  const state: SettingsDialogState = {
    settings: () => current,
    save: async (next) => {
      current = sanitizeSettings(next)
      saves.push(current)
    },
    reset: async () => {
      current = sanitizeSettings(undefined)
    },
    debugInfo: () => debugInfo,
    clearDebug: async () => {
      cleared += 1
    },
  }

  const ctx = {
    ui: {
      dialog: {
        select: async (options: { options: unknown[] }) => {
          menus.push(options.options)
          return responses.selects.shift() as never
        },
        prompt: async () => responses.prompts.shift(),
        confirm: async () => responses.confirms.shift(),
        alert: async (options: unknown) => {
          alerts.push(options)
        },
      },
      toast: {
        show: () => {},
      },
    },
  } as unknown as Context

  return { ctx, state, responses, saves, alerts, menus, cleared: () => cleared, current: () => current }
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

  test("toggles showCountdown", async () => {
    const h = harness()
    expect(h.current().showCountdown).toBe(false)
    h.responses.selects.push("showCountdown", "done")
    await openPeakBadgeSettings(h.ctx, h.state)
    expect(h.current().showCountdown).toBe(true)
    expect(h.saves).toHaveLength(1)
  })

  test("edits the Desktop badge style", async () => {
    const h = harness()
    expect(h.current().style).toBe("pill")
    h.responses.selects.push("style", "compact", "done")
    await openPeakBadgeSettings(h.ctx, h.state)
    expect(h.current().style).toBe("compact")
    expect(h.saves).toHaveLength(1)
  })

  test("toggles the Desktop ring and pulse switches", async () => {
    const h = harness()
    h.responses.selects.push("showRing", "pulse", "done")
    await openPeakBadgeSettings(h.ctx, h.state)
    expect(h.current().showRing).toBe(false)
    expect(h.current().pulse).toBe(false)
    expect(h.saves).toHaveLength(2)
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

  test("shows the installed version", async () => {
    const h = harness()
    h.responses.selects.push("done")
    await openPeakBadgeSettings(h.ctx, h.state)
    const menu = h.menus[0] as Array<{ title?: string; description?: string; disabled?: boolean }>
    const version = menu.find((option) => option.title === "Version")
    expect(version?.description).toBe(`v${PLUGIN_VERSION}`)
    expect(version?.disabled).toBe(true)
  })

  test("shows only Enabled and About when disabled", async () => {
    const h = harness({ enabled: false })
    h.responses.selects.push("done")
    await openPeakBadgeSettings(h.ctx, h.state)
    const menu = h.menus[0] as Array<{ title?: string; disabled?: boolean }>
    expect(menu.map((option) => option.title)).toEqual(["Enabled", "Version", "Done"])
    expect(menu.find((option) => option.title === "Version")?.disabled).toBe(true)
  })

  test("toggles the master switch", async () => {
    const h = harness()
    h.responses.selects.push("enabled", "done")
    await openPeakBadgeSettings(h.ctx, h.state)
    expect(h.current().enabled).toBe(false)
    expect(h.saves).toHaveLength(1)
  })

  test("toggles showModel and debug independently", async () => {
    const h = harness()
    h.responses.selects.push("showModel", "debug", "done")
    await openPeakBadgeSettings(h.ctx, h.state)
    expect(h.current().showModel).toBe(true)
    expect(h.current().debug).toBe(true)
    expect(h.saves).toHaveLength(2)
  })

  test("clears the debug log", async () => {
    const h = harness()
    h.responses.selects.push("debugClear", "done")
    await openPeakBadgeSettings(h.ctx, h.state)
    expect(h.cleared()).toBe(1)
  })
})
