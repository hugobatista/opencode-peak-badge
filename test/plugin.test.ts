import { plugin as registerBunPlugin } from "bun"
import { afterAll, describe, expect, test } from "bun:test"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import solid from "@opentui/solid/bun-plugin"
import {
  DEFAULT_SETTINGS,
  modelLines,
  sanitizeSettings,
  type PeakBadgeSettings,
} from "../gui/lib/settings"

registerBunPlugin(solid)

// Isolate the plugin's model.json source from the real TUI state dir. The
// plugin resolves `<XDG_STATE_HOME>/opencode` on setup, so this must be set
// before any harness is created.
const stateRoot = mkdtempSync(join(tmpdir(), "peak-badge-state-"))
const modelDir = join(stateRoot, "opencode")
mkdirSync(modelDir, { recursive: true })
process.env.XDG_STATE_HOME = stateRoot

const modelFile = join(modelDir, "model.json")

// Test-only clock. The plugin itself always uses the real clock; tests set this
// and call `refresh()` to evaluate a peak boundary.
let fakeNow: Date | undefined

function writeModelFile(recent: Array<{ providerID: string; modelID: string }> | undefined): void {
  if (recent === undefined) rmSync(modelFile, { force: true })
  else writeFileSync(modelFile, JSON.stringify({ recent }))
}

const mod = await import("../tui/index.tsx")

const RGBA = (r: number) => ({ r, g: 0, b: 0, a: 1 })

type Badge = { label: string; peak: boolean; until?: number } | undefined
type ModelRef = { providerID: string; id: string }
type SlotClaim = {
  append?: string
  prepend?: string
  render: (input: { sessionID?: string; mode?: string; showDetails?: boolean }) => unknown
}
type CommandLike = {
  id?: string
  title?: string
  group?: string
  palette?: true
  slash?: { name: string; aliases?: string[] }
  run?: (input?: string) => unknown
}
type KeymapLayerLike = { mode?: string; commands?: readonly CommandLike[] }

type SessionSeed = { id: string; parentID?: string; model?: ModelRef }

type Harness = {
  events: Array<{ type: string; handler: (e: unknown) => void }>
  claims: SlotClaim[]
  layers: Array<() => KeymapLayerLike>
  cleanup: () => void
  badge: (sessionID?: string) => Badge
  badgeText: (sessionID?: string) => string
  refresh: () => void
  applyRecentModel: () => Promise<void>
  refreshHomeModel: () => Promise<void>
  refreshSettings: () => Promise<void>
  emitSettings: (settings: PeakBadgeSettings) => void
  setDefaultModel: (model: ModelRef | null) => void
  setSession: (session: SessionSeed) => void
  setRunning: (id: string, running: boolean) => void
  emit: (type: string, data: unknown) => void
}

function createHarness(config: {
  defaultModel: ModelRef | null
  settings?: Partial<PeakBadgeSettings>
  sessions?: SessionSeed[]
  running?: string[]
}): Harness {
  const events: Array<{ type: string; handler: (e: unknown) => void }> = []
  const claims: SlotClaim[] = []
  const layers: Array<() => KeymapLayerLike> = []
  const sessions = new Map<string, { parentID?: string; model?: ModelRef }>()
  const running = new Set<string>(config.running ?? [])
  let defaultModel = config.defaultModel
  let storedSettings = sanitizeSettings({ ...DEFAULT_SETTINGS, ...config.settings })
  let settingsHandler: ((event: { data: { settings: unknown } }) => void) | undefined

  for (const session of config.sessions ?? []) {
    sessions.set(session.id, { parentID: session.parentID, model: session.model })
  }

  function children(id: string): string[] {
    const out: string[] = []
    for (const [sessionID, record] of sessions) {
      if (record.parentID === id) out.push(sessionID)
    }
    return out
  }

  const ctx = {
    location: { directory: "/project" },
    app: { version: "2.0.10", channel: "dev" },
    client: {
      model: {
        default: async () => ({ location: { directory: "/project" }, data: defaultModel }),
      },
      session: {
        get: async ({ sessionID }: { sessionID: string }) => ({
          id: sessionID,
          model: sessions.get(sessionID)?.model,
        }),
      },
      rpc: () => ({
        get: async () => ({ settings: storedSettings }),
        set: async (input: { settings: unknown }) => {
          storedSettings = sanitizeSettings(input.settings)
          return { settings: storedSettings }
        },
        reset: async () => {
          storedSettings = sanitizeSettings(undefined)
          return { settings: storedSettings }
        },
        events: {
          on: (_name: string, handler: (event: { data: { settings: unknown } }) => void) => {
            settingsHandler = handler
            return () => {
              if (settingsHandler === handler) settingsHandler = undefined
            }
          },
        },
      }),
    },
    data: {
      on: (type: string, handler: (e: unknown) => void) => {
        events.push({ type, handler })
        return () => {}
      },
      session: {
        get: (id: string) => {
          const record = sessions.get(id)
          return record ? { id, model: record.model } : undefined
        },
        family: (id: string) => children(id),
        status: (id: string) => (running.has(id) ? "running" : "idle"),
        sync: async () => {},
      },
    },
    theme: {
      text: { muted: RGBA(128), feedback: { warning: { base: RGBA(255) } } },
    },
    keymap: {
      layer: (factory: () => KeymapLayerLike) => {
        layers.push(factory)
      },
    },
    ui: {
      slot: (claim: SlotClaim) => {
        claims.push(claim)
        return () => {}
      },
      toast: {
        show: () => {},
      },
    },
    storage: { memory: () => [{}, () => {}] },
  }

  const cleanup = mod.default.setup(ctx as never) as unknown as () => void

  return {
    events,
    claims,
    layers,
    cleanup,
    badge: mod.__test.badge as (sessionID?: string) => Badge,
    badgeText: mod.__test.badgeText as (sessionID?: string) => string,
    refresh: () => mod.__test.refresh?.(fakeNow),
    applyRecentModel: mod.__test.applyRecentModel as () => Promise<void>,
    refreshHomeModel: mod.__test.refreshHomeModel as () => Promise<void>,
    refreshSettings: mod.__test.refreshSettings as () => Promise<void>,
    emitSettings: (settings) => {
      storedSettings = sanitizeSettings(settings)
      settingsHandler?.({ data: { settings: storedSettings } })
    },
    setDefaultModel: (model) => {
      defaultModel = model
    },
    setSession: (session) => {
      sessions.set(session.id, { parentID: session.parentID, model: session.model })
    },
    setRunning: (id, value) => {
      if (value) running.add(id)
      else running.delete(id)
    },
    emit: (type, data) => {
      for (const event of events) {
        if (event.type === type) event.handler({ type, data })
      }
    },
  }
}

const setFake = (iso: string) => {
  fakeNow = new Date(iso)
}
const clearFake = () => {
  fakeNow = undefined
}
const setEnvFake = (iso: string) => {
  process.env.OPENCODE_PEAK_HOURS_FAKE_TIME = iso
}
const clearEnvFake = () => {
  delete process.env.OPENCODE_PEAK_HOURS_FAKE_TIME
}

const DS_FLASH: ModelRef = { providerID: "opencode-go", id: "deepseek-v4-flash" }
const GLM: ModelRef = { providerID: "opencode-go", id: "glm-5.3-flash" }

const cleanups: Array<() => void> = []

// The default model is fetched asynchronously during setup; await that first
// fetch so the home/session fallback is deterministic in tests.
async function init(
  defaultModel: ModelRef | null,
  settings?: Partial<PeakBadgeSettings>,
  sessions?: SessionSeed[],
  running?: string[],
): Promise<Harness> {
  // Start every test without a picked model so only explicit fixtures apply.
  writeModelFile(undefined)
  const harness = createHarness({ defaultModel, settings, sessions, running })
  cleanups.push(harness.cleanup)
  await harness.refreshSettings()
  await harness.applyRecentModel()
  await harness.refreshHomeModel()
  return harness
}

describe("module shape", () => {
  test("default export has id and setup fn, no tui/server", () => {
    expect(mod.default?.id).toBe("peak-badge")
    expect(typeof mod.default?.setup).toBe("function")
    expect((mod.default as unknown as Record<string, unknown>).tui).toBeUndefined()
    expect((mod.default as unknown as Record<string, unknown>).server).toBeUndefined()
  })

  test("registers the settings command and slash command", async () => {
    const harness = await init(DS_FLASH)
    const layer = harness.layers[0]!()
    expect(layer.mode).toBe("global")
    const commands = harness.layers.flatMap((factory) => factory().commands ?? [])
    const settings = commands.find((command) => command.id === "peak-badge.settings")
    expect(settings?.palette).toBe(true)
    expect(settings?.slash?.name).toBe("peak-badge")
  })
})

describe("slots", () => {
  test("claims the session and home footer status slots", async () => {
    const harness = await init(DS_FLASH)
    const paths = harness.claims.map((claim) => claim.append).sort()
    expect(paths).toEqual(["home.footer.status", "prompt.footer.status"])
  })

  test("session slot renders nothing without a sessionID", async () => {
    const harness = await init(DS_FLASH)
    const session = harness.claims.find((claim) => claim.append === "prompt.footer.status")!
    expect(session.render({ sessionID: undefined, mode: "normal", showDetails: false })).toBeNull()
  })
})

describe("default (home) model", () => {
  test("tracked default -> [PEAK] in peak", async () => {
    const harness = await init(DS_FLASH)
    setFake("2026-09-07T08:30:00Z")
    harness.refresh()
    expect(harness.badge(undefined)).toMatchObject({ label: "[PEAK]", peak: true })
    expect(harness.badge(undefined)?.until).toBe(Date.parse("2026-09-07T10:00:00Z"))
  })

  test("[OFF-PEAK] off-peak", async () => {
    const harness = await init(DS_FLASH)
    setFake("2026-09-07T12:00:00Z")
    harness.refresh()
    expect(harness.badge(undefined)).toMatchObject({ label: "[OFF-PEAK]", peak: false })
  })

  test("[OFF-PEAK] on weekends", async () => {
    const harness = await init(DS_FLASH)
    setFake("2026-09-12T07:00:00Z")
    harness.refresh()
    expect(harness.badge(undefined)).toMatchObject({ label: "[OFF-PEAK]", peak: false })
  })

  test("untracked default -> no badge", async () => {
    const harness = await init(GLM)
    setFake("2026-09-07T08:30:00Z")
    harness.refresh()
    expect(harness.badge(undefined)).toBeUndefined()
  })

  test("no default model -> no badge", async () => {
    const harness = await init(null)
    setFake("2026-09-07T08:30:00Z")
    harness.refresh()
    expect(harness.badge(undefined)).toBeUndefined()
  })

  test("model.updated re-fetches the default model", async () => {
    const harness = await init(GLM)
    setFake("2026-09-07T08:30:00Z")
    harness.refresh()
    expect(harness.badge(undefined)).toBeUndefined()
    harness.setDefaultModel(DS_FLASH)
    harness.emit("model.updated", {})
    await harness.refreshHomeModel()
    expect(harness.badge(undefined)).toMatchObject({ label: "[PEAK]", peak: true })
  })
})

describe("fake time", () => {
  test("shared fake time works without the environment variable", async () => {
    clearFake()
    clearEnvFake()
    const harness = await init(DS_FLASH, { fakeTime: "2026-09-07T08:30:00Z" })
    harness.refresh()
    expect(harness.badge(undefined)).toMatchObject({ label: "[PEAK]", peak: true })
  })

  test("environment variable works without shared fake time", async () => {
    clearFake()
    setEnvFake("2026-09-07T08:30:00Z")
    const harness = await init(DS_FLASH)
    harness.refresh()
    expect(harness.badge(undefined)).toMatchObject({ label: "[PEAK]", peak: true })
  })

  test("environment variable overrides shared fake time in the TUI", async () => {
    clearFake()
    setEnvFake("2026-09-07T08:30:00Z")
    const harness = await init(DS_FLASH, { fakeTime: "2026-09-07T12:00:00Z" })
    harness.refresh()
    expect(harness.badge(undefined)).toMatchObject({ label: "[PEAK]", peak: true })
  })
})

describe("shared settings", () => {
  test("labels come from the server settings", async () => {
    const harness = await init(DS_FLASH, { labelPeak: "[HOT]" })
    setFake("2026-09-07T08:30:00Z")
    harness.refresh()
    expect(harness.badge(undefined)).toMatchObject({ label: "[HOT]", peak: true })
  })

  test("windows come from the server settings", async () => {
    const harness = await init(DS_FLASH, { windows: [["12:00", "14:00"]] })
    setFake("2026-09-07T08:30:00Z")
    harness.refresh()
    expect(harness.badge(undefined)).toMatchObject({ label: "[OFF-PEAK]", peak: false })
  })

  test("empty models tracks nothing", async () => {
    const harness = await init(DS_FLASH, { models: [] })
    setFake("2026-09-07T08:30:00Z")
    harness.refresh()
    expect(harness.badge(undefined)).toBeUndefined()
  })

  test("an updated event replaces the settings", async () => {
    const harness = await init(DS_FLASH)
    setFake("2026-09-07T08:30:00Z")
    harness.refresh()
    expect(harness.badge(undefined)).toMatchObject({ label: "[PEAK]", peak: true })
    harness.emitSettings({ ...DEFAULT_SETTINGS, windows: [["12:00", "14:00"]] })
    expect(harness.badge(undefined)).toMatchObject({ label: "[OFF-PEAK]", peak: false })
  })

  test("a reset event restores the defaults", async () => {
    const harness = await init(DS_FLASH, { labelPeak: "[HOT]" })
    setFake("2026-09-07T08:30:00Z")
    harness.refresh()
    expect(harness.badge(undefined)).toMatchObject({ label: "[HOT]", peak: true })
    harness.emitSettings(DEFAULT_SETTINGS)
    expect(harness.badge(undefined)).toMatchObject({ label: "[PEAK]", peak: true })
  })
})

describe("picked model (model.json)", () => {
  const DS_PICK = { providerID: "opencode-go", modelID: "deepseek-v4-flash" }

  test("home badge follows the picked model, not the server default", async () => {
    const harness = await init(GLM)
    setFake("2026-09-07T08:30:00Z")
    harness.refresh()
    expect(harness.badge(undefined)).toBeUndefined()
    writeModelFile([DS_PICK])
    await harness.applyRecentModel()
    expect(harness.badge(undefined)).toMatchObject({ label: "[PEAK]", peak: true })
  })

  test("clearing model.json restores the server default", async () => {
    const harness = await init(GLM)
    setFake("2026-09-07T08:30:00Z")
    harness.refresh()
    writeModelFile([DS_PICK])
    await harness.applyRecentModel()
    expect(harness.badge(undefined)).toMatchObject({ label: "[PEAK]", peak: true })
    writeModelFile(undefined)
    await harness.applyRecentModel()
    expect(harness.badge(undefined)).toBeUndefined()
  })

  test("a pick applies to the active session until it is committed", async () => {
    const harness = await init(GLM, undefined, [{ id: "s1" }])
    setFake("2026-09-07T08:30:00Z")
    harness.refresh()
    expect(harness.badge("s1")).toBeUndefined()
    writeModelFile([DS_PICK])
    await harness.applyRecentModel()
    expect(harness.badge("s1")).toMatchObject({ label: "[PEAK]", peak: true })
    harness.emit("session.model.selected", {
      sessionID: "s1",
      model: { providerID: "opencode-go", id: "glm-5.3-flash" },
    })
    expect(harness.badge("s1")).toBeUndefined()
  })

  test("session.created with a model feeds the badge", async () => {
    const harness = await init(GLM)
    setFake("2026-09-07T08:30:00Z")
    harness.refresh()
    harness.emit("session.created", { sessionID: "s9", model: { providerID: "opencode-go", id: "deepseek-v4-flash" } })
    expect(harness.badge("s9")).toMatchObject({ label: "[PEAK]", peak: true })
  })

  test("session.deleted clears committed models", async () => {
    const harness = await init(GLM)
    setFake("2026-09-07T08:30:00Z")
    harness.refresh()
    harness.emit("session.created", { sessionID: "s1", model: { providerID: "opencode-go", id: "deepseek-v4-flash" } })
    expect(harness.badge("s1")).toMatchObject({ label: "[PEAK]", peak: true })
    harness.emit("session.deleted", { sessionID: "s1" })
    expect(harness.badge("s1")).toBeUndefined()
  })
})

describe("session model", () => {
  test("uses the session model from the data store", async () => {
    const harness = await init(GLM, undefined, [{ id: "s1", model: DS_FLASH }])
    setFake("2026-09-07T08:30:00Z")
    harness.refresh()
    expect(harness.badge("s1")).toMatchObject({ label: "[PEAK]", peak: true })
  })

  test("falls back to the default model when the session has none", async () => {
    const harness = await init(DS_FLASH, undefined, [{ id: "s1" }])
    setFake("2026-09-07T08:30:00Z")
    harness.refresh()
    expect(harness.badge("s1")).toMatchObject({ label: "[PEAK]", peak: true })
  })

  test("follows a model change in the store", async () => {
    const harness = await init(GLM, undefined, [{ id: "s1", model: DS_FLASH }])
    setFake("2026-09-07T08:30:00Z")
    harness.refresh()
    expect(harness.badge("s1")).toMatchObject({ label: "[PEAK]", peak: true })
    harness.setSession({ id: "s1", model: GLM })
    expect(harness.badge("s1")).toBeUndefined()
  })

  test("showModel: true shows the model key alongside the label", async () => {
    const harness = await init(DS_FLASH, { showModel: true }, [{ id: "s1", model: DS_FLASH }])
    setFake("2026-09-07T08:30:00Z")
    harness.refresh()
    expect(harness.badgeText("s1")).toBe("[PEAK] opencode-go/deepseek-v4-flash")
  })

  test("showModel: true and showCountdown: true compose label, countdown and model", async () => {
    const harness = await init(
      DS_FLASH,
      { showModel: true, showCountdown: true },
      [{ id: "s1", model: DS_FLASH }],
    )
    setFake("2026-09-07T08:30:00Z")
    harness.refresh()
    expect(harness.badgeText("s1")).toBe("[PEAK] 1h30 opencode-go/deepseek-v4-flash")
  })

  test("showCountdown: true appends the time to the next transition", async () => {
    const harness = await init(DS_FLASH, { showCountdown: true }, [{ id: "s1", model: DS_FLASH }])
    setFake("2026-09-07T08:30:00Z")
    harness.refresh()
    expect(harness.badgeText("s1")).toBe("[PEAK] 1h30")
    setFake("2026-09-07T12:00:00Z")
    harness.refresh()
    expect(harness.badgeText("s1")).toBe("[OFF-PEAK] 13h")
    setFake("2026-09-12T07:00:00Z")
    harness.refresh()
    expect(harness.badgeText("s1")).toBe("[OFF-PEAK] 1d 18h")
  })

  test("countdown shows <1m in the final minute", async () => {
    const harness = await init(DS_FLASH, { showCountdown: true }, [{ id: "s1", model: DS_FLASH }])
    setFake("2026-09-07T09:59:30Z")
    harness.refresh()
    expect(harness.badgeText("s1")).toBe("[PEAK] <1m")
  })

  test("countdown is off by default", async () => {
    const harness = await init(DS_FLASH, undefined, [{ id: "s1", model: DS_FLASH }])
    setFake("2026-09-07T08:30:00Z")
    harness.refresh()
    expect(harness.badgeText("s1")).toBe("[PEAK]")
  })

  test("updated showCountdown setting changes the badge live", async () => {
    const harness = await init(DS_FLASH, undefined, [{ id: "s1", model: DS_FLASH }])
    setFake("2026-09-07T08:30:00Z")
    harness.refresh()
    expect(harness.badgeText("s1")).toBe("[PEAK]")
    harness.emitSettings({ ...DEFAULT_SETTINGS, showCountdown: true })
    expect(harness.badgeText("s1")).toBe("[PEAK] 1h30")
    harness.emitSettings({ ...DEFAULT_SETTINGS, showCountdown: false })
    expect(harness.badgeText("s1")).toBe("[PEAK]")
  })

  test("home badge includes the countdown", async () => {
    const harness = await init(DS_FLASH, { showCountdown: true })
    setFake("2026-09-07T08:30:00Z")
    harness.refresh()
    expect(harness.badgeText(undefined)).toBe("[PEAK] 1h30")
  })

  test("countdown follows custom labels and is omitted without a transition", async () => {
    const custom = await init(
      DS_FLASH,
      { labelPeak: "[HOT]", showCountdown: true },
      [{ id: "s1", model: DS_FLASH }],
    )
    setFake("2026-09-07T08:30:00Z")
    custom.refresh()
    expect(custom.badgeText("s1")).toBe("[HOT] 1h30")

    const noWindows = await init(
      DS_FLASH,
      { windows: [], showCountdown: true },
      [{ id: "s2", model: DS_FLASH }],
    )
    setFake("2026-09-07T08:30:00Z")
    noWindows.refresh()
    expect(noWindows.badgeText("s2")).toBe("[OFF-PEAK]")
  })

  test("showModel: true shows only the model key when no rule matches", async () => {
    const harness = await init(GLM, { showModel: true }, [{ id: "s1", model: GLM }])
    setFake("2026-09-07T08:30:00Z")
    harness.refresh()
    expect(harness.badgeText("s1")).toBe("opencode-go/glm-5.3-flash")
  })
})

describe("subagents", () => {
  test("running child in peak feeds the parent badge", async () => {
    const harness = await init(
      GLM,
      undefined,
      [{ id: "child1", parentID: "main1", model: DS_FLASH }],
      ["child1"],
    )
    setFake("2026-09-07T08:30:00Z")
    harness.refresh()
    expect(harness.badge("main1")).toMatchObject({ label: "[PEAK]", peak: true })
  })

  test("running child off-peak -> [OFF-PEAK]", async () => {
    const harness = await init(
      GLM,
      undefined,
      [{ id: "child1", parentID: "main1", model: DS_FLASH }],
      ["child1"],
    )
    setFake("2026-09-07T12:00:00Z")
    harness.refresh()
    expect(harness.badge("main1")).toMatchObject({ label: "[OFF-PEAK]", peak: false })
  })

  test("idle child is ignored", async () => {
    const harness = await init(GLM, undefined, [{ id: "child1", parentID: "main1", model: DS_FLASH }])
    setFake("2026-09-07T08:30:00Z")
    harness.refresh()
    expect(harness.badge("main1")).toBeUndefined()
  })

  test("nested running grandchild feeds the parent badge", async () => {
    const harness = await init(
      GLM,
      undefined,
      [
        { id: "child1", parentID: "main1", model: GLM },
        { id: "grandchild1", parentID: "child1", model: DS_FLASH },
      ],
      ["grandchild1"],
    )
    setFake("2026-09-07T08:30:00Z")
    harness.refresh()
    expect(harness.badge("main1")).toMatchObject({ label: "[PEAK]", peak: true })
  })

  test("peak child wins over an off-peak main", async () => {
    const harness = await init(
      GLM,
      {
        models: modelLines([
          { id: "opencode-go/glm-5.3-flash", windows: [["12:00", "14:00"]], weekdaysOnly: false },
          "re:^opencode-go/deepseek-v4-flash$",
        ]),
      },
      [{ id: "child1", parentID: "main1", model: DS_FLASH }],
      ["child1"],
    )
    setFake("2026-09-07T08:30:00Z")
    harness.refresh()
    expect(harness.badge("main1")).toMatchObject({ label: "[PEAK]", peak: true })
  })

  test("subagents:false ignores children", async () => {
    const harness = await init(
      GLM,
      { subagents: false },
      [{ id: "child1", parentID: "main1", model: DS_FLASH }],
      ["child1"],
    )
    setFake("2026-09-07T08:30:00Z")
    harness.refresh()
    expect(harness.badge("main1")).toBeUndefined()
  })

  test("a child becoming idle drops the badge", async () => {
    const harness = await init(
      GLM,
      undefined,
      [{ id: "child1", parentID: "main1", model: DS_FLASH }],
      ["child1"],
    )
    setFake("2026-09-07T08:30:00Z")
    harness.refresh()
    expect(harness.badge("main1")).toMatchObject({ label: "[PEAK]", peak: true })
    harness.setRunning("child1", false)
    expect(harness.badge("main1")).toBeUndefined()
  })
})

describe("alwaysShow", () => {
  test("untracked main with alwaysShow:true -> badge from default windows", async () => {
    const harness = await init(GLM, { alwaysShow: true })
    setFake("2026-09-07T08:30:00Z")
    harness.refresh()
    expect(harness.badge(undefined)).toMatchObject({ label: "[PEAK]", peak: true })
  })

  test("untracked main with alwaysShow:true -> [OFF-PEAK] off-peak", async () => {
    const harness = await init(GLM, { alwaysShow: true })
    setFake("2026-09-07T12:00:00Z")
    harness.refresh()
    expect(harness.badge(undefined)).toMatchObject({ label: "[OFF-PEAK]", peak: false })
  })

  test("alwaysShow:false -> no badge for untracked main", async () => {
    const harness = await init(GLM)
    setFake("2026-09-07T08:30:00Z")
    harness.refresh()
    expect(harness.badge(undefined)).toBeUndefined()
  })
})

afterAll(() => {
  clearFake()
  clearEnvFake()
  for (const fn of cleanups) fn()
  writeModelFile(undefined)
  rmSync(stateRoot, { recursive: true, force: true })
})
