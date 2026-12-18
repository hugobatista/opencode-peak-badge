import { describe, expect, test } from "bun:test"
import { DEFAULT_MODELS, DEFAULT_WINDOWS, type ModelEntrySpec, type WindowSpec } from "../gui/lib/core"
import {
  DEFAULT_SETTINGS,
  defaultSettings,
  formatBadgeStyle,
  formatModels,
  formatWindows,
  isBadgeStyle,
  isHHMM,
  isWindowValid,
  isValidFakeTime,
  isValidModelLine,
  isValidPollSeconds,
  modelLines,
  onOff,
  parseModelLine,
  parseModelLines,
  resolveSettings,
  sanitizeSettings,
  settingsFromEnvelope,
} from "../gui/lib/settings"

describe("default settings", () => {
  test("sanitizeSettings(undefined) returns the built-ins", () => {
    expect(sanitizeSettings(undefined)).toEqual({
      ...DEFAULT_SETTINGS,
      models: modelLines(DEFAULT_MODELS),
      windows: DEFAULT_WINDOWS,
    })
  })

  test("defaultSettings returns fresh arrays", () => {
    const first = defaultSettings()
    const second = defaultSettings()
    first.models.push("extra")
    expect(second.models).toEqual(DEFAULT_SETTINGS.models)
    expect(DEFAULT_SETTINGS.models).not.toContain("extra")
  })

  test("default Desktop appearance preserves the current pill look", () => {
    expect(DEFAULT_SETTINGS.style).toBe("pill")
    expect(DEFAULT_SETTINGS.showRing).toBe(true)
    expect(DEFAULT_SETTINGS.pulse).toBe(true)
  })
})

describe("sanitizeSettings", () => {
  test("fills missing fields and keeps valid overrides", () => {
    const settings = sanitizeSettings({
      labelPeak: "[HOT]",
      windows: [["09:00", "11:00"]],
      weekdaysOnly: false,
    })
    expect(settings.labelPeak).toBe("[HOT]")
    expect(settings.labelOffPeak).toBe(DEFAULT_SETTINGS.labelOffPeak)
    expect(settings.windows).toEqual([["09:00", "11:00"]])
    expect(settings.weekdaysOnly).toBe(false)
    expect(settings.pollSeconds).toBe(DEFAULT_SETTINGS.pollSeconds)
  })

  test("preserves empty arrays", () => {
    const settings = sanitizeSettings({ models: [], windows: [] })
    expect(settings.models).toEqual([])
    expect(settings.windows).toEqual([])
  })

  test("drops invalid fields", () => {
    const settings = sanitizeSettings({
      models: [1],
      windows: [["01:00"]],
      weekdaysOnly: "yes",
      pollSeconds: 10,
      labelPeak: 1,
      labelOffPeak: false,
      subagents: "no",
      alwaysShow: "no",
      debug: 1,
      fakeTime: 2,
      unknown: true,
    })
    expect(settings).toEqual(DEFAULT_SETTINGS)
    expect(settings).not.toHaveProperty("unknown")
  })

  test("non-object values return defaults", () => {
    expect(sanitizeSettings(null)).toEqual(DEFAULT_SETTINGS)
    expect(sanitizeSettings("settings")).toEqual(DEFAULT_SETTINGS)
    expect(sanitizeSettings([])).toEqual(DEFAULT_SETTINGS)
  })

  test("migrates the old debug flag to showModel", () => {
    const settings = sanitizeSettings({ debug: true })
    expect(settings.showModel).toBe(true)
    expect(settings.debug).toBe(false)
  })

  test("accepts the enabled switch and ignores other values", () => {
    expect(sanitizeSettings({ enabled: false }).enabled).toBe(false)
    expect(sanitizeSettings({ enabled: "no" }).enabled).toBe(true)
  })

  test("keeps showCountdown when valid and defaults it to false", () => {
    expect(sanitizeSettings({ showCountdown: true }).showCountdown).toBe(true)
    expect(sanitizeSettings({ showCountdown: "yes" }).showCountdown).toBe(false)
    expect(sanitizeSettings({}).showCountdown).toBe(false)
  })

  test("keeps showModel and debug when both exist", () => {
    const settings = sanitizeSettings({ showModel: true, debug: true })
    expect(settings.showModel).toBe(true)
    expect(settings.debug).toBe(true)
  })

  test("keeps valid Desktop appearance values and rejects invalid ones", () => {
    for (const style of ["pill", "compact", "text"] as const) {
      expect(sanitizeSettings({ style }).style).toBe(style)
    }
    expect(sanitizeSettings({ style: "fancy" }).style).toBe(DEFAULT_SETTINGS.style)
    expect(sanitizeSettings({ style: 1 }).style).toBe(DEFAULT_SETTINGS.style)
    expect(sanitizeSettings({ showRing: false, pulse: false })).toMatchObject({
      showRing: false,
      pulse: false,
    })
    expect(sanitizeSettings({ showRing: "no", pulse: 0 })).toMatchObject({
      showRing: true,
      pulse: true,
    })
  })
})

describe("model lines", () => {
  test("serializes strings and objects", () => {
    const lines = modelLines([
      "opencode-go/deepseek-v4-flash",
      { pattern: "^acme/.*$", windows: [["09:00", "17:00"]], weekdaysOnly: false },
    ])
    expect(lines[0]).toBe("opencode-go/deepseek-v4-flash")
    expect(JSON.parse(lines[1]!)).toEqual({
      pattern: "^acme/.*$",
      windows: [["09:00", "17:00"]],
      weekdaysOnly: false,
    })
  })

  test("parses plain ids and regexes", () => {
    expect(parseModelLine(" opencode-go/deepseek-v4-flash ")).toBe("opencode-go/deepseek-v4-flash")
    expect(parseModelLine("re:^opencode-go/deepseek")).toBe("re:^opencode-go/deepseek")
    expect(parseModelLine("")).toBeUndefined()
    expect(parseModelLine("   ")).toBeUndefined()
  })

  test("parses object entries and validates their shape", () => {
    expect(parseModelLine('{"id":"acme/model","weekdaysOnly":false}')).toEqual({
      id: "acme/model",
      weekdaysOnly: false,
    })
    expect(parseModelLine('{"pattern":"^acme/","windows":[["01:00","02:00"]]}')).toEqual({
      pattern: "^acme/",
      windows: [["01:00", "02:00"]],
    })
    expect(parseModelLine('{"id":""}')).toBeUndefined()
    expect(parseModelLine('{"pattern":""}')).toBeUndefined()
    expect(parseModelLine('{"id":"acme/model","windows":"nope"}')).toBeUndefined()
    expect(parseModelLine('{"id":"acme/model","windows":[["01:00"]]}')).toBeUndefined()
    expect(parseModelLine('{"id":"acme/model","weekdaysOnly":"yes"}')).toBeUndefined()
    expect(parseModelLine("{}")).toBeUndefined()
    expect(parseModelLine("{not json")).toBeUndefined()
    expect(parseModelLine("[]")).toBeUndefined()
  })

  test("prefers pattern when an object has both", () => {
    expect(parseModelLine('{"id":"acme/id","pattern":"^acme/" }')).toEqual({ pattern: "^acme/" })
  })

  test("filter invalid lines", () => {
    expect(parseModelLines(["a/b", "", "{bad", '{"id":"c/d"}'])).toEqual([
      "a/b",
      { id: "c/d" },
    ])
  })

  test("validates ids, regexes and per-entry windows", () => {
    expect(isValidModelLine("opencode-go/deepseek-v4-flash")).toBe(true)
    expect(isValidModelLine("re:^opencode-go/(deepseek|glm)")).toBe(true)
    expect(isValidModelLine("re:[")).toBe(false)
    expect(isValidModelLine("re:^(a+)+$")).toBe(false)
    expect(isValidModelLine('{"pattern":"^acme/","windows":[["01:00","02:00"]]}')).toBe(true)
    expect(isValidModelLine('{"pattern":"^acme/","windows":[["25:00","02:00"]]}')).toBe(false)
    expect(isValidModelLine("")).toBe(false)
  })
})

describe("field validation", () => {
  test("HH:MM", () => {
    expect(isHHMM("01:00")).toBe(true)
    expect(isHHMM("23:59")).toBe(true)
    expect(isHHMM("24:00")).toBe(false)
    expect(isHHMM("1:00")).toBe(true)
    expect(isHHMM("01:0")).toBe(false)
    expect(isHHMM("")).toBe(false)
  })

  test("windows need both edges", () => {
    expect(isWindowValid(["01:00", "04:00"])).toBe(true)
    expect(isWindowValid(["01:00", "25:00"])).toBe(false)
    expect(isWindowValid(["", "04:00"])).toBe(false)
  })

  test("poll seconds are at least 1", () => {
    expect(isValidPollSeconds("1")).toBe(true)
    expect(isValidPollSeconds("10")).toBe(true)
    expect(isValidPollSeconds("1.5")).toBe(true)
    expect(isValidPollSeconds("0")).toBe(false)
    expect(isValidPollSeconds("")).toBe(false)
    expect(isValidPollSeconds("nope")).toBe(false)
  })

  test("fake time is ISO or empty", () => {
    expect(isValidFakeTime("")).toBe(true)
    expect(isValidFakeTime("   ")).toBe(true)
    expect(isValidFakeTime("2026-09-07T08:30:00Z")).toBe(true)
    expect(isValidFakeTime("not-a-date")).toBe(false)
  })
})

describe("resolveSettings", () => {
  test("defaults match the DeepSeek defaults", () => {
    const resolved = resolveSettings(DEFAULT_SETTINGS)
    expect(resolved.enabled).toBe(true)
    expect(resolved.rules.exact.size).toBe(0)
    expect(resolved.rules.patterns.length).toBe(DEFAULT_MODELS.length)
    expect(resolved.labels).toEqual({ peak: "[PEAK]", offPeak: "[OFF-PEAK]" })
    expect(resolved.pollSeconds).toBe(10)
    expect(resolved.subagents).toBe(true)
    expect(resolved.alwaysShow).toBe(false)
    expect(resolved.showModel).toBe(false)
    expect(resolved.showCountdown).toBe(false)
    expect(resolved.style).toBe("pill")
    expect(resolved.showRing).toBe(true)
    expect(resolved.pulse).toBe(true)
    expect(resolved.debug).toBe(false)
    expect(resolved.fakeTime).toBeUndefined()
  })

  test("empty models and windows are respected", () => {
    const resolved = resolveSettings({ ...DEFAULT_SETTINGS, models: [], windows: [] })
    expect(resolved.rules.exact.size).toBe(0)
    expect(resolved.rules.patterns).toEqual([])
    expect(resolved.rules.fallback.windows).toEqual([])
  })

  test("overrides labels, flags, polling, debug and fake time", () => {
    const resolved = resolveSettings({
      ...DEFAULT_SETTINGS,
      labelPeak: "[HOT]",
      labelOffPeak: "[COLD]",
      pollSeconds: "30",
      subagents: false,
      alwaysShow: true,
      style: "compact",
      showModel: true,
      showCountdown: true,
      showRing: false,
      pulse: false,
      debug: true,
      fakeTime: "2026-09-07T08:30:00Z",
    })
    expect(resolved.labels).toEqual({ peak: "[HOT]", offPeak: "[COLD]" })
    expect(resolved.pollSeconds).toBe(30)
    expect(resolved.subagents).toBe(false)
    expect(resolved.alwaysShow).toBe(true)
    expect(resolved.style).toBe("compact")
    expect(resolved.showModel).toBe(true)
    expect(resolved.showCountdown).toBe(true)
    expect(resolved.showRing).toBe(false)
    expect(resolved.pulse).toBe(false)
    expect(resolved.debug).toBe(true)
    expect(resolved.fakeTime).toBe("2026-09-07T08:30:00Z")
  })

  test("invalid polling falls back to 10", () => {
    expect(resolveSettings({ ...DEFAULT_SETTINGS, pollSeconds: "0" }).pollSeconds).toBe(10)
    expect(resolveSettings({ ...DEFAULT_SETTINGS, pollSeconds: "-5" }).pollSeconds).toBe(10)
    expect(resolveSettings({ ...DEFAULT_SETTINGS, pollSeconds: "Infinity" }).pollSeconds).toBe(10)
    expect(resolveSettings({ ...DEFAULT_SETTINGS, pollSeconds: "" }).pollSeconds).toBe(10)
    expect(resolveSettings({ ...DEFAULT_SETTINGS, pollSeconds: "nope" }).pollSeconds).toBe(10)
  })

  test("empty fake time means the real clock", () => {
    expect(resolveSettings({ ...DEFAULT_SETTINGS, fakeTime: "  " }).fakeTime).toBeUndefined()
  })

  test("parses model lines with per-entry overrides", () => {
    const windows: WindowSpec[] = [["09:00", "17:00"]]
    const entries: ModelEntrySpec[] = [{ pattern: "^acme/.*$", windows, weekdaysOnly: false }]
    const resolved = resolveSettings({ ...DEFAULT_SETTINGS, models: modelLines(entries) })
    expect(resolved.rules.patterns[0]?.windows).toEqual([
      { start: 540, end: 1020 },
    ])
    expect(resolved.rules.patterns[0]?.weekdaysOnly).toBe(false)
  })
})

describe("settingsFromEnvelope", () => {
  test("reads valid envelopes", () => {
    const settings = settingsFromEnvelope({ settings: { labelPeak: "[HOT]" } })
    expect(settings.labelPeak).toBe("[HOT]")
    expect(settings.labelOffPeak).toBe(DEFAULT_SETTINGS.labelOffPeak)
  })

  test("invalid envelopes become defaults", () => {
    expect(settingsFromEnvelope(null)).toEqual(DEFAULT_SETTINGS)
    expect(settingsFromEnvelope({})).toEqual(DEFAULT_SETTINGS)
    expect(settingsFromEnvelope({ settings: null })).toEqual(DEFAULT_SETTINGS)
  })
})

describe("formatting", () => {
  test("windows", () => {
    expect(formatWindows([])).toBe("none")
    expect(formatWindows([["01:00", "04:00"], ["06:00", "10:00"]])).toBe("01:00 - 04:00, 06:00 - 10:00")
  })

  test("models", () => {
    expect(formatModels([])).toBe("none")
    expect(formatModels(["a/b"])).toBe("a/b")
    expect(formatModels(["a/b", "c/d", "e/f"])).toBe("a/b, c/d, ...")
  })

  test("booleans", () => {
    expect(onOff(true)).toBe("on")
    expect(onOff(false)).toBe("off")
  })

  test("badge styles", () => {
    expect(isBadgeStyle("pill")).toBe(true)
    expect(isBadgeStyle("compact")).toBe(true)
    expect(isBadgeStyle("text")).toBe(true)
    expect(isBadgeStyle("other")).toBe(false)
    expect(formatBadgeStyle("pill")).toBe("Pill")
    expect(formatBadgeStyle("compact")).toBe("Compact")
    expect(formatBadgeStyle("text")).toBe("Text only")
  })
})
