import { describe, expect, test } from "bun:test"
import {
  badgeFor,
  badgeForModels,
  badgeForModelsWithRules,
  badgeLabel,
  currentNow,
  formatCountdown,
  inWindow,
  isPeakUtc,
  matchRule,
  mergeBadges,
  modelKey,
  modelRulesFor,
  nextBadgeChange,
  previousBadgeChange,
  parseHHMM,
  parseWindows,
  resolveRules,
  runningSubagentRefs,
  type ModelRef,
} from "../gui/lib/core"

const windows = parseWindows([["01:00", "04:00"], ["06:00", "10:00"]])
const d = (iso: string) => new Date(iso)

describe("parseHHMM", () => {
  test("01:00 -> 60", () => expect(parseHHMM("01:00")).toBe(60))
  test("10:00 -> 600", () => expect(parseHHMM("10:00")).toBe(600))
  test("25:00 invalid", () => expect(parseHHMM("25:00")).toBeUndefined())
  test("garbage invalid", () => expect(parseHHMM("abc")).toBeUndefined())
})

describe("parseWindows", () => {
  test("default windows", () => expect(parseWindows([["01:00", "04:00"], ["06:00", "10:00"]])).toEqual([
    { start: 60, end: 240 },
    { start: 360, end: 600 },
  ]))
  test("drops invalid windows", () =>
    expect(parseWindows([["01:00", "04:00"], ["xx", "10:00"]])).toEqual([{ start: 60, end: 240 }]))
})

describe("isPeakUtc (DeepSeek windows: 01:00-04:00, 06:00-10:00 UTC, Mon-Fri)", () => {
  test("Mon 08:30 -> peak", () => expect(isPeakUtc(d("2026-09-07T08:30:00Z"), windows)).toBe(true))
  test("Mon 02:30 -> peak", () => expect(isPeakUtc(d("2026-09-07T02:30:00Z"), windows)).toBe(true))
  test("Mon 04:30 gap -> off-peak", () => expect(isPeakUtc(d("2026-09-07T04:30:00Z"), windows)).toBe(false))
  test("Mon 12:00 -> off-peak", () => expect(isPeakUtc(d("2026-09-07T12:00:00Z"), windows)).toBe(false))
  test("boundary start 06:00 inclusive", () => expect(isPeakUtc(d("2026-09-07T06:00:00Z"), windows)).toBe(true))
  test("boundary end 04:00 exclusive", () => expect(isPeakUtc(d("2026-09-07T04:00:00Z"), windows)).toBe(false))
  test("boundary end 10:00 exclusive", () => expect(isPeakUtc(d("2026-09-07T10:00:00Z"), windows)).toBe(false))
  test("boundary start 01:00 inclusive", () => expect(isPeakUtc(d("2026-09-07T01:00:00Z"), windows)).toBe(true))
  test("Sat 07:00 weekend -> off-peak", () => expect(isPeakUtc(d("2026-09-12T07:00:00Z"), windows)).toBe(false))
  test("Sun 02:30 weekend -> off-peak", () => expect(isPeakUtc(d("2026-09-13T02:30:00Z"), windows)).toBe(false))
  test("weekdaysOnly=false, Sat 07:00 -> peak", () =>
    expect(isPeakUtc(d("2026-09-12T07:00:00Z"), windows, false)).toBe(true))
})

describe("inWindow (wrap past midnight)", () => {
  const wrap = [{ start: 1380, end: 120 }]
  test("23:30 in", () => expect(inWindow(23 * 60 + 30, wrap[0]!)).toBe(true))
  test("01:00 in", () => expect(inWindow(60, wrap[0]!)).toBe(true))
  test("12:00 out", () => expect(inWindow(720, wrap[0]!)).toBe(false))
})

describe("modelKey", () => {
  test("lowercases", () => expect(modelKey("opencode-go", "DeepSeek-V4-Flash")).toBe("opencode-go/deepseek-v4-flash"))
})

describe("resolveRules defaults", () => {
  const defaults = resolveRules({})
  test("3 patterns for any deepseek model across opencode-go, opencode zen and deepseek", () =>
    expect(defaults.patterns.map((rule) => rule.id)).toEqual([
      "^opencode-go/deepseek",
      "^opencode/deepseek",
      "^deepseek/deepseek",
    ]))
  test("deepseek-v4-flash on opencode-go matches", () =>
    expect(matchRule(defaults, modelKey("opencode-go", "deepseek-v4-flash"))).toBeDefined())
  test("deepseek-v4.1-flash on opencode-go matches", () =>
    expect(matchRule(defaults, modelKey("opencode-go", "deepseek-v4.1-flash"))).toBeDefined())
  test("deepseek-v4.1-pro on opencode matches", () =>
    expect(matchRule(defaults, modelKey("opencode", "deepseek-v4.1-pro"))).toBeDefined())
  test("deepseek-v4.1-flash-vision-exp on deepseek matches", () =>
    expect(matchRule(defaults, modelKey("deepseek", "deepseek-v4.1-flash-vision-exp"))).toBeDefined())
  test("deepseek-v4-pro on opencode matches", () =>
    expect(matchRule(defaults, modelKey("opencode", "deepseek-v4-pro"))).toBeDefined())
  test("deepseek-v4-flash-vision-exp on deepseek matches", () =>
    expect(matchRule(defaults, modelKey("deepseek", "deepseek-v4-flash-vision-exp"))).toBeDefined())
  test("deepseek-flash alias matches", () =>
    expect(matchRule(defaults, modelKey("opencode-go", "deepseek-flash"))).toBeDefined())
  test("non-deepseek model not matched", () =>
    expect(matchRule(defaults, modelKey("opencode-go", "glm-5.3-flash"))).toBeUndefined())
  test("qwen model not matched", () =>
    expect(matchRule(defaults, modelKey("opencode-go", "qwen3.8-flash"))).toBeUndefined())
  test("windows", () =>
    expect(matchRule(defaults, modelKey("opencode-go", "deepseek-v4-flash"))?.windows).toEqual(windows))
  test("weekdaysOnly", () =>
    expect(matchRule(defaults, modelKey("opencode-go", "deepseek-v4-flash"))?.weekdaysOnly).toBe(true))
})

describe("resolveRules inheritance and per-entry override", () => {
  const custom = resolveRules({
    windows: [["09:00", "11:00"]],
    weekdaysOnly: false,
    models: [
      "opencode-go/deepseek-v4-flash",
      { id: "zai/glm-5.3", windows: [["14:00", "18:00"]], weekdaysOnly: true },
    ],
  })
  test("string entry inherits top-level windows", () =>
    expect(matchRule(custom, modelKey("opencode-go", "deepseek-v4-flash"))?.windows).toEqual([{ start: 540, end: 660 }]))
  test("string entry inherits top-level weekdaysOnly", () =>
    expect(matchRule(custom, modelKey("opencode-go", "deepseek-v4-flash"))?.weekdaysOnly).toBe(false))
  test("object entry overrides windows", () =>
    expect(matchRule(custom, modelKey("zai", "glm-5.3"))?.windows).toEqual([{ start: 840, end: 1080 }]))
  test("object entry overrides weekdaysOnly", () =>
    expect(matchRule(custom, modelKey("zai", "glm-5.3"))?.weekdaysOnly).toBe(true))
})

describe("resolveRules normalization", () => {
  const normalized = resolveRules({ models: [" OPENCODE-GO/DeepSeek-V4-Flash ", "", { id: "" }] })
  test("keys normalized and empties skipped", () =>
    expect([...normalized.exact.keys()]).toEqual(["opencode-go/deepseek-v4-flash"]))
})

describe("resolveRules regex matching", () => {
  test("re: string pattern matches and inherits shared windows", () => {
    const rules = resolveRules({ models: ["re:^opencode-go/deepseek"] })
    const rule = matchRule(rules, modelKey("opencode-go", "deepseek-v4-flash"))
    expect(rule).toBeDefined()
    expect(rule?.windows).toEqual(windows)
    expect(rule?.weekdaysOnly).toBe(true)
  })

  test("{ pattern } object overrides windows", () => {
    const rules = resolveRules({
      models: [{ pattern: "^opencode-go/deepseek", windows: [["14:00", "18:00"]] }],
    })
    const rule = matchRule(rules, modelKey("opencode-go", "deepseek-flash"))
    expect(rule).toBeDefined()
    expect(rule?.windows).toEqual([{ start: 840, end: 1080 }])
  })

  test("pattern matching is case-insensitive on the full key", () => {
    const rules = resolveRules({ models: ["re:^OPENCODE-GO/DeepSeek"] })
    expect(matchRule(rules, modelKey("opencode-go", "deepseek-v4-flash"))).toBeDefined()
  })

  test("exact entry beats an earlier pattern", () => {
    const rules = resolveRules({
      models: ["re:^opencode-go/deepseek", "opencode-go/deepseek-flash"],
    })
    expect(matchRule(rules, modelKey("opencode-go", "deepseek-flash"))?.id).toBe("opencode-go/deepseek-flash")
  })

  test("patterns match in declaration order, first wins", () => {
    const rules = resolveRules({
      models: ["re:^opencode-go/deepseek-v4-flash", "re:^opencode-go/deepseek"],
    })
    expect(matchRule(rules, modelKey("opencode-go", "deepseek-v4-flash"))?.id).toBe("^opencode-go/deepseek-v4-flash")
  })

  test("invalid regex pattern is dropped", () => {
    const rules = resolveRules({ models: ["re:[", "opencode-go/deepseek-v4-flash"] })
    expect(rules.patterns).toEqual([])
    expect([...rules.exact.keys()]).toEqual(["opencode-go/deepseek-v4-flash"])
  })

  test("empty re: pattern is dropped", () => {
    const rules = resolveRules({ models: ["re:^opencode-go/deepseek", "re:"] })
    expect(rules.patterns.map((rule) => rule.id)).toEqual(["^opencode-go/deepseek"])
  })

  test("nested quantifiers (ReDoS) pattern is dropped", () => {
    const rules = resolveRules({ models: ["re:^(a+)+$", "re:^opencode-go/deepseek"] })
    expect(rules.patterns.map((rule) => rule.id)).toEqual(["^opencode-go/deepseek"])
  })
})

describe("badgeFor", () => {
  const flash = matchRule(resolveRules({}), modelKey("opencode-go", "deepseek-v4-flash"))
  const labels = { peak: "[PEAK]", offPeak: "[OFF-PEAK]" }
  test("peak", () => expect(badgeFor(d("2026-09-07T08:30:00Z"), flash, labels)).toEqual({ label: "[PEAK]", peak: true }))
  test("off-peak", () => expect(badgeFor(d("2026-09-07T12:00:00Z"), flash, labels)).toEqual({ label: "[OFF-PEAK]", peak: false }))
  test("weekend", () => expect(badgeFor(d("2026-09-12T07:00:00Z"), flash, labels)).toEqual({ label: "[OFF-PEAK]", peak: false }))
  test("no rule -> undefined", () => expect(badgeFor(d("2026-09-07T08:30:00Z"), undefined, labels)).toBeUndefined())
  test("untracked model -> undefined", () =>
    expect(badgeFor(d("2026-09-07T08:30:00Z"), matchRule(resolveRules({}), modelKey("opencode-go", "glm-5.3-flash")), labels)).toBeUndefined())
})

describe("mergeBadges", () => {
  const labels = { peak: "[PEAK]", offPeak: "[OFF-PEAK]" }
  const flash = matchRule(resolveRules({}), modelKey("opencode-go", "deepseek-v4-flash"))
  const peak = badgeFor(d("2026-09-07T08:30:00Z"), flash, labels)
  const off = badgeFor(d("2026-09-07T12:00:00Z"), flash, labels)
  test("empty -> undefined", () => expect(mergeBadges([])).toBeUndefined())
  test("all undefined -> undefined", () => expect(mergeBadges([undefined, undefined])).toBeUndefined())
  test("single off-peak passes through", () => expect(mergeBadges([off])).toEqual(off))
  test("single peak passes through", () => expect(mergeBadges([peak])).toEqual(peak))
  test("undefined and off-peak -> off-peak", () => expect(mergeBadges([undefined, off])).toEqual(off))
  test("peak wins over off-peak", () => expect(mergeBadges([off, peak])).toEqual(peak))
  test("later off-peak does not override peak", () => expect(mergeBadges([peak, off])).toEqual(peak))
})

describe("nextBadgeChange", () => {
  const flash = matchRule(resolveRules({}), modelKey("opencode-go", "deepseek-v4-flash"))!
  const saturday = matchRule(
    resolveRules({ models: [{ id: "x/y", windows: [["06:00", "10:00"]], weekdaysOnly: false }] }),
    modelKey("x", "y"),
  )!

  test("no rules -> undefined", () => expect(nextBadgeChange(d("2026-09-07T08:30:00Z"), [])).toBeUndefined())
  test("peak ends at the window end", () =>
    expect(nextBadgeChange(d("2026-09-07T08:30:00Z"), [flash])).toEqual(d("2026-09-07T10:00:00Z")))
  test("off-peak waits for the next window start", () =>
    expect(nextBadgeChange(d("2026-09-07T12:00:00Z"), [flash])).toEqual(d("2026-09-08T01:00:00Z")))
  test("gap between windows ends at the next start", () =>
    expect(nextBadgeChange(d("2026-09-07T04:30:00Z"), [flash])).toEqual(d("2026-09-07T06:00:00Z")))
  test("weekend waits for Monday", () =>
    expect(nextBadgeChange(d("2026-09-12T07:00:00Z"), [flash])).toEqual(d("2026-09-14T01:00:00Z")))
  test("a rule without weekdaysOnly keeps a Saturday window", () =>
    expect(nextBadgeChange(d("2026-09-12T07:00:00Z"), [saturday])).toEqual(d("2026-09-12T10:00:00Z")))
  test("overnight window ends after midnight", () => {
    const overnight = matchRule(
      resolveRules({ models: [{ id: "x/y", windows: [["22:00", "02:00"]], weekdaysOnly: false }] }),
      modelKey("x", "y"),
    )!
    expect(nextBadgeChange(d("2026-09-07T23:00:00Z"), [overnight])).toEqual(d("2026-09-08T02:00:00Z"))
  })
  test("aggregate peak ignores a gap covered by another rule", () => {
    const continuous = matchRule(
      resolveRules({
        models: [
          { id: "x/y", windows: [["01:00", "10:00"]] },
          "re:^opencode-go/deepseek",
        ],
      }),
      modelKey("x", "y"),
    )!
    expect(nextBadgeChange(d("2026-09-07T08:30:00Z"), [flash, continuous])).toEqual(d("2026-09-07T10:00:00Z"))
  })
  test("permanently off-peak -> undefined", () => {
    const disabled = matchRule(resolveRules({ windows: [] }), modelKey("opencode-go", "deepseek-v4-flash"))!
    expect(nextBadgeChange(d("2026-09-07T08:30:00Z"), [disabled])).toBeUndefined()
  })
})

describe("previousBadgeChange", () => {
  const flash = matchRule(resolveRules({}), modelKey("opencode-go", "deepseek-v4-flash"))!
  const overnight = matchRule(
    resolveRules({ models: [{ id: "x/y", windows: [["22:00", "02:00"]], weekdaysOnly: false }] }),
    modelKey("x", "y"),
  )!

  test("no rules -> undefined", () => expect(previousBadgeChange(d("2026-09-07T08:30:00Z"), [])).toBeUndefined())
  test("peak starts at the window start", () =>
    expect(previousBadgeChange(d("2026-09-07T08:30:00Z"), [flash])).toEqual(d("2026-09-07T06:00:00Z")))
  test("exact window start includes the transition at now", () =>
    expect(previousBadgeChange(d("2026-09-07T06:00:00Z"), [flash])).toEqual(d("2026-09-07T06:00:00Z")))
  test("gap follows the window end", () =>
    expect(previousBadgeChange(d("2026-09-07T04:30:00Z"), [flash])).toEqual(d("2026-09-07T04:00:00Z")))
  test("off-peak starts at the previous window end", () =>
    expect(previousBadgeChange(d("2026-09-07T12:00:00Z"), [flash])).toEqual(d("2026-09-07T10:00:00Z")))
  test("weekend off-peak starts on Friday evening", () =>
    expect(previousBadgeChange(d("2026-09-12T07:00:00Z"), [flash])).toEqual(d("2026-09-11T10:00:00Z")))
  test("overnight window keeps its start across midnight", () =>
    expect(previousBadgeChange(d("2026-09-08T01:00:00Z"), [overnight])).toEqual(
      d("2026-09-07T22:00:00Z"),
    ))
  test("aggregate peak ignores a gap covered by another rule", () => {
    const continuous = matchRule(
      resolveRules({
        models: [
          { id: "x/y", windows: [["01:00", "10:00"]] },
          "re:^opencode-go/deepseek",
        ],
      }),
      modelKey("x", "y"),
    )!
    expect(previousBadgeChange(d("2026-09-07T04:30:00Z"), [flash, continuous])).toEqual(
      d("2026-09-07T01:00:00Z"),
    )
  })
  test("a permanently fixed state has no transition", () => {
    const disabled = matchRule(resolveRules({ windows: [] }), modelKey("opencode-go", "deepseek-v4-flash"))!
    expect(previousBadgeChange(d("2026-09-07T08:30:00Z"), [disabled])).toBeUndefined()
    const always = matchRule(
      resolveRules({ models: [{ id: "x/y", windows: [["00:00", "00:00"]], weekdaysOnly: false }] }),
      modelKey("x", "y"),
    )!
    expect(previousBadgeChange(d("2026-09-07T08:30:00Z"), [always])).toBeUndefined()
  })
})

describe("resolveRules fallback", () => {
  test("uses top-level windows and weekdaysOnly", () => {
    const rules = resolveRules({ windows: [["09:00", "11:00"]], weekdaysOnly: false })
    expect(rules.fallback.windows).toEqual([{ start: 540, end: 660 }])
    expect(rules.fallback.weekdaysOnly).toBe(false)
  })
  test("uses default windows and weekday-only when unset", () => {
    const rules = resolveRules({})
    expect(rules.fallback.windows).toEqual(windows)
    expect(rules.fallback.weekdaysOnly).toBe(true)
  })
})

describe("currentNow", () => {
  test("uses a valid fake time", () =>
    expect(currentNow("2026-09-07T08:30:00Z").toISOString()).toBe("2026-09-07T08:30:00.000Z"))
  test("invalid fake time falls back to the real clock", () => {
    const fallback = d("2026-09-07T12:00:00Z")
    expect(currentNow("not-a-date", fallback)).toBe(fallback)
  })
  test("missing fake time falls back to the real clock", () => {
    const fallback = d("2026-09-07T12:00:00Z")
    expect(currentNow(undefined, fallback)).toBe(fallback)
  })
})

describe("empty configuration arrays", () => {
  test("models: [] tracks nothing", () => {
    const rules = resolveRules({ models: [] })
    expect(rules.exact.size).toBe(0)
    expect(rules.patterns).toEqual([])
  })

  test("models: [] overrides the default DeepSeek patterns", () => {
    const rules = resolveRules({ models: [] })
    expect(matchRule(rules, modelKey("opencode-go", "deepseek-v4-flash"))).toBeUndefined()
  })

  test("windows: [] disables peak windows", () => {
    const rules = resolveRules({ windows: [] })
    const rule = matchRule(rules, modelKey("opencode-go", "deepseek-v4-flash"))
    expect(rules.fallback.windows).toEqual([])
    expect(rule?.windows).toEqual([])
    expect(badgeFor(d("2026-09-07T08:30:00Z"), rule, { peak: "[PEAK]", offPeak: "[OFF-PEAK]" })).toEqual({
      label: "[OFF-PEAK]",
      peak: false,
    })
  })
})

describe("modelRulesFor", () => {
  const defaults = resolveRules({})
  const flash: ModelRef = { providerID: "opencode-go", id: "deepseek-v4-flash" }
  const glm: ModelRef = { providerID: "opencode-go", id: "glm-5.3-flash" }

  test("deduplicates a subagent matching the same rule as the main model", () => {
    const rules = modelRulesFor({
      now: d("2026-09-07T08:30:00Z"),
      rules: defaults,
      labels: { peak: "[PEAK]", offPeak: "[OFF-PEAK]" },
      main: flash,
      subagents: [flash],
      alwaysShow: false,
    })
    expect(rules).toHaveLength(1)
    expect(rules[0]?.id).toBe("^opencode-go/deepseek")
  })

  test("returns empty rules for an untracked model without alwaysShow", () => {
    expect(
      modelRulesFor({
        now: d("2026-09-07T08:30:00Z"),
        rules: defaults,
        labels: { peak: "[PEAK]", offPeak: "[OFF-PEAK]" },
        main: glm,
        subagents: [],
        alwaysShow: false,
      }),
    ).toEqual([])
  })

  test("badgeForModelsWithRules exposes the contributing rules", () => {
    const result = badgeForModelsWithRules({
      now: d("2026-09-07T08:30:00Z"),
      rules: defaults,
      labels: { peak: "[PEAK]", offPeak: "[OFF-PEAK]" },
      main: flash,
      subagents: [],
      alwaysShow: false,
    })
    expect(result.rules).toHaveLength(1)
    expect(result.state).toMatchObject({ peak: true, until: d("2026-09-07T10:00:00Z").getTime() })
  })
})

describe("badgeForModels", () => {
  const labels = { peak: "[PEAK]", offPeak: "[OFF-PEAK]" }
  const flash: ModelRef = { providerID: "opencode-go", id: "deepseek-v4-flash" }
  const glm: ModelRef = { providerID: "opencode-go", id: "glm-5.3-flash" }
  const defaults = resolveRules({})
  const withGlmWindow = resolveRules({
    models: [
      { id: "opencode-go/glm-5.3-flash", windows: [["12:00", "14:00"]], weekdaysOnly: false },
      "re:^opencode-go/deepseek-v4-flash$",
    ],
  })

  test("main model peak", () =>
    expect(
      badgeForModels({
        now: d("2026-09-07T08:30:00Z"),
        rules: defaults,
        labels,
        main: flash,
        subagents: [],
        alwaysShow: false,
      }),
    ).toEqual({
      label: "[PEAK]",
      peak: true,
      since: d("2026-09-07T06:00:00Z").getTime(),
      until: d("2026-09-07T10:00:00Z").getTime(),
    }))

  test("untracked main without alwaysShow -> undefined", () =>
    expect(
      badgeForModels({
        now: d("2026-09-07T08:30:00Z"),
        rules: defaults,
        labels,
        main: glm,
        subagents: [],
        alwaysShow: false,
      }),
    ).toBeUndefined())

  test("alwaysShow uses the fallback windows", () =>
    expect(
      badgeForModels({
        now: d("2026-09-07T08:30:00Z"),
        rules: defaults,
        labels,
        main: glm,
        subagents: [],
        alwaysShow: true,
      }),
    ).toEqual({
      label: "[PEAK]",
      peak: true,
      since: d("2026-09-07T06:00:00Z").getTime(),
      until: d("2026-09-07T10:00:00Z").getTime(),
    }))

  test("running subagent peak wins over an off-peak main", () =>
    expect(
      badgeForModels({
        now: d("2026-09-07T08:30:00Z"),
        rules: withGlmWindow,
        labels,
        main: glm,
        subagents: [flash],
        alwaysShow: false,
      }),
    ).toEqual({
      label: "[PEAK]",
      peak: true,
      since: d("2026-09-07T06:00:00Z").getTime(),
      until: d("2026-09-07T10:00:00Z").getTime(),
    }))

  test("unmatched subagent adds nothing", () =>
    expect(
      badgeForModels({
        now: d("2026-09-07T08:30:00Z"),
        rules: withGlmWindow,
        labels,
        main: glm,
        subagents: [{ providerID: "other", id: "model" }],
        alwaysShow: false,
      }),
    ).toEqual({
      label: "[OFF-PEAK]",
      peak: false,
      since: d("2026-09-06T14:00:00Z").getTime(),
      until: d("2026-09-07T12:00:00Z").getTime(),
    }))

  test("aggregate peak remains until the last contributing peak ends", () => {
    const continuous = resolveRules({
      models: [
        "re:^opencode-go/deepseek-v4-flash$",
        { id: "opencode-go/glm-5.3-flash", windows: [["01:00", "10:00"]], weekdaysOnly: false },
      ],
    })
    expect(
      badgeForModels({
        now: d("2026-09-07T04:30:00Z"),
        rules: continuous,
        labels,
        main: glm,
        subagents: [flash],
        alwaysShow: false,
      }),
    ).toEqual({
      label: "[PEAK]",
      peak: true,
      since: d("2026-09-07T01:00:00Z").getTime(),
      until: d("2026-09-07T10:00:00Z").getTime(),
    })
  })

  test("off-peak main waits for the next peak start", () =>
    expect(
      badgeForModels({
        now: d("2026-09-07T12:00:00Z"),
        rules: defaults,
        labels,
        main: flash,
        subagents: [],
        alwaysShow: false,
      }),
    ).toEqual({
      label: "[OFF-PEAK]",
      peak: false,
      since: d("2026-09-07T10:00:00Z").getTime(),
      until: d("2026-09-08T01:00:00Z").getTime(),
    }))
})

describe("formatCountdown", () => {
  const now = d("2026-09-07T08:30:00Z")
  const after = (minutes: number, seconds = 0) =>
    formatCountdown(now.getTime() + minutes * 60_000 + seconds * 1000, now)

  test("under a minute", () => {
    expect(formatCountdown(now.getTime() + 59_000, now)).toBe("<1m")
    expect(formatCountdown(now.getTime() + 1, now)).toBe("<1m")
  })
  test("minutes under an hour", () => {
    expect(after(1)).toBe("1m")
    expect(after(45, 59)).toBe("45m")
  })
  test("hours and zero-padded minutes", () => {
    expect(after(60)).toBe("1h")
    expect(after(135)).toBe("2h15")
    expect(after(120, 59)).toBe("2h")
    expect(after(150)).toBe("2h30")
    expect(after(125)).toBe("2h05")
    expect(after(23 * 60 + 59)).toBe("23h59")
  })
  test("days drop minutes", () => {
    expect(after(24 * 60)).toBe("1d")
    expect(after(28 * 60)).toBe("1d 4h")
    expect(after(24 * 60 + 45)).toBe("1d")
    expect(after(51 * 60)).toBe("2d 3h")
  })
  test("no remaining time or invalid", () => {
    expect(formatCountdown(now.getTime(), now)).toBeUndefined()
    expect(formatCountdown(now.getTime() - 1000, now)).toBeUndefined()
    expect(formatCountdown(Number.NaN, now)).toBeUndefined()
  })
})

describe("badgeLabel", () => {
  const now = d("2026-09-07T08:30:00Z")
  const state = { label: "[PEAK]", peak: true, until: d("2026-09-07T10:00:00Z").getTime() }

  test("appends the countdown when enabled", () => {
    expect(badgeLabel(state, now, true)).toBe("[PEAK] 1h30")
  })
  test("omits the countdown when disabled", () => {
    expect(badgeLabel(state, now, false)).toBe("[PEAK]")
  })
  test("omits the countdown when no transition is known", () => {
    expect(badgeLabel({ label: "[OFF-PEAK]", peak: false }, now, true)).toBe("[OFF-PEAK]")
  })
  test("undefined state -> empty", () => {
    expect(badgeLabel(undefined, now, true)).toBe("")
  })
})

describe("runningSubagentRefs", () => {
  const flash: ModelRef = { providerID: "opencode-go", id: "deepseek-v4-flash" }
  const glm: ModelRef = { providerID: "opencode-go", id: "glm-5.3-flash" }
  const models = new Map<string, ModelRef>([
    ["child", flash],
    ["grandchild", glm],
  ])
  const families = new Map<string, readonly string[]>([
    ["main", ["child"]],
    ["child", ["grandchild"]],
  ])

  test("walks nested descendants and keeps only running sessions", () => {
    const refs = runningSubagentRefs({
      sessionID: "main",
      family: (id) => families.get(id) ?? [],
      status: (id) => (id === "child" || id === "grandchild" ? "running" : "idle"),
      model: (id) => models.get(id),
    })
    expect(refs).toEqual([flash, glm])
  })

  test("idle child is ignored", () => {
    const refs = runningSubagentRefs({
      sessionID: "main",
      family: (id) => families.get(id) ?? [],
      status: () => "idle",
      model: (id) => models.get(id),
    })
    expect(refs).toEqual([])
  })

  test("deduplicates family entries that already include descendants", () => {
    const refs = runningSubagentRefs({
      sessionID: "main",
      family: (id) => (id === "main" ? ["child", "grandchild"] : id === "child" ? ["grandchild"] : []),
      status: () => "running",
      model: (id) => models.get(id),
    })
    expect(refs).toHaveLength(2)
    expect(new Set(refs.map((ref) => ref.id))).toEqual(new Set(["deepseek-v4-flash", "glm-5.3-flash"]))
  })

  test("missing model is skipped", () => {
    const refs = runningSubagentRefs({
      sessionID: "main",
      family: () => ["child"],
      status: () => "running",
      model: () => undefined,
    })
    expect(refs).toEqual([])
  })
})
