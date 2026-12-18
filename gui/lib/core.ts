export type WindowSpec = readonly [start: string, end: string]

export type MinuteWindow = { start: number; end: number }

export type ModelEntryObject =
  | { id: string; windows?: WindowSpec[]; weekdaysOnly?: boolean }
  | { pattern: string; windows?: WindowSpec[]; weekdaysOnly?: boolean }

export type ModelEntrySpec = string | ModelEntryObject

export type RuleOptions = {
  models?: ModelEntrySpec[]
  windows?: WindowSpec[]
  weekdaysOnly?: boolean
}

export type ResolvedModelRule = {
  id: string
  windows: MinuteWindow[]
  weekdaysOnly: boolean
  regex?: RegExp
}

export type RuleSet = {
  exact: Map<string, ResolvedModelRule>
  patterns: ResolvedModelRule[]
  fallback: ResolvedModelRule
}

export type BadgeState = {
  label: string
  peak: boolean
  /** Epoch milliseconds when the current peak/off-peak segment started, when known. */
  since?: number
  /** Epoch milliseconds of the next peak/off-peak transition, when known. */
  until?: number
}

export type ModelRef = { providerID: string; id: string }

export const DEFAULT_WINDOWS: WindowSpec[] = [
  ["01:00", "04:00"],
  ["06:00", "10:00"],
]

export const DEFAULT_MODELS: ModelEntrySpec[] = [
  "re:^opencode-go/deepseek",
  "re:^opencode/deepseek",
  "re:^deepseek/deepseek",
]

// Resolves the clock used by the badge. `fakeTime` comes from the shared
// settings; the TUI also passes its test-only environment variable.
export function currentNow(fakeTime?: string, realNow: Date = new Date()): Date {
  if (fakeTime) {
    const parsed = new Date(fakeTime)
    if (!Number.isNaN(parsed.getTime())) return parsed
  }
  return realNow
}

export function parseHHMM(value: string): number | undefined {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim())
  if (!match) return undefined
  const hours = Number(match[1])
  const minutes = Number(match[2])
  if (hours > 23 || minutes > 59) return undefined
  return hours * 60 + minutes
}

export function parseWindow(spec: WindowSpec): MinuteWindow | undefined {
  const start = parseHHMM(spec[0])
  const end = parseHHMM(spec[1])
  if (start === undefined || end === undefined) return undefined
  return { start, end }
}

export function parseWindows(specs: readonly WindowSpec[]): MinuteWindow[] {
  const windows: MinuteWindow[] = []
  for (const spec of specs) {
    const window = parseWindow(spec)
    if (window) windows.push(window)
  }
  return windows
}

export function inWindow(minutes: number, window: MinuteWindow): boolean {
  if (window.end <= window.start) return minutes >= window.start || minutes < window.end
  return minutes >= window.start && minutes < window.end
}

export function isPeakUtc(now: Date, windows: readonly MinuteWindow[], weekdaysOnly = true): boolean {
  if (weekdaysOnly) {
    const day = now.getUTCDay()
    if (day === 0 || day === 6) return false
  }
  const minutes = now.getUTCHours() * 60 + now.getUTCMinutes()
  return windows.some((window) => inWindow(minutes, window))
}

export function modelKey(providerID: string, modelID: string): string {
  return `${providerID}/${modelID}`.trim().toLowerCase()
}

function buildRule(
  id: string,
  spec: { windows?: WindowSpec[]; weekdaysOnly?: boolean },
  defaultWindows: MinuteWindow[],
  defaultWeekdays: boolean,
): ResolvedModelRule {
  return {
    id,
    windows: spec.windows?.length ? parseWindows(spec.windows) : defaultWindows,
    weekdaysOnly: spec.weekdaysOnly ?? defaultWeekdays,
  }
}

export function resolveRules(options: RuleOptions = {}): RuleSet {
  const defaultWindows = parseWindows(options.windows ?? DEFAULT_WINDOWS)
  const defaultWeekdays = options.weekdaysOnly ?? true
  const entries = options.models ?? DEFAULT_MODELS
  const exact = new Map<string, ResolvedModelRule>()
  const patterns: ResolvedModelRule[] = []
  for (const entry of entries) {
    if (typeof entry === "string") {
      const trimmed = entry.trim()
      if (!trimmed) continue
      if (trimmed.toLowerCase().startsWith("re:")) {
        const source = trimmed.slice(3)
        if (!source.trim()) continue
        const regex = compileRegex(source)
        if (!regex) continue
        patterns.push({ id: source, regex, windows: defaultWindows, weekdaysOnly: defaultWeekdays })
      } else {
        const id = trimmed.toLowerCase()
        exact.set(id, buildRule(id, {}, defaultWindows, defaultWeekdays))
      }
    } else if ("pattern" in entry) {
      const source = entry.pattern
      if (!source.trim()) continue
      const regex = compileRegex(source)
      if (!regex) continue
      patterns.push({
        id: source,
        regex,
        windows: entry.windows?.length ? parseWindows(entry.windows) : defaultWindows,
        weekdaysOnly: entry.weekdaysOnly ?? defaultWeekdays,
      })
    } else {
      const id = entry.id.trim().toLowerCase()
      if (!id) continue
      exact.set(id, buildRule(id, entry, defaultWindows, defaultWeekdays))
    }
  }
  return {
    exact,
    patterns,
    fallback: { id: "", windows: defaultWindows, weekdaysOnly: defaultWeekdays },
  }
}

// Whether one configured model entry is usable. Shared by the settings editors
// so a typo in an exact id or an unsafe regex is reported instead of silently
// matching nothing.
export function isValidModelEntry(entry: ModelEntrySpec): boolean {
  const rules = resolveRules({ models: [entry] })
  return rules.exact.size > 0 || rules.patterns.length > 0
}

function isSafeRegex(source: string): boolean {
  let depth = 0
  let inClass = false
  for (let i = 0; i < source.length; i++) {
    const ch = source[i]!
    if (ch === "\\") {
      i++
      continue
    }
    if (ch === "[") {
      inClass = true
      continue
    }
    if (ch === "]") {
      inClass = false
      continue
    }
    if (inClass) continue
    if (ch === "(") depth++
    else if (ch === ")") depth = Math.max(0, depth - 1)
    else if (depth > 0 && "+*}".includes(ch)) return false
  }
  return true
}

function compileRegex(source: string): RegExp | undefined {
  try {
    if (!isSafeRegex(source)) return undefined
    return new RegExp(source, "i")
  } catch {
    // An invalid regex is ignored; resolveRules skips this entry.
    return undefined
  }
}

export function matchRule(rules: RuleSet, key: string): ResolvedModelRule | undefined {
  const exact = rules.exact.get(key)
  if (exact) return exact
  for (const rule of rules.patterns) {
    if (rule.regex!.test(key)) return rule
  }
  return undefined
}

export function badgeFor(
  now: Date,
  rule: ResolvedModelRule | undefined,
  labels: { peak: string; offPeak: string },
): BadgeState | undefined {
  if (!rule) return undefined
  const peak = isPeakUtc(now, rule.windows, rule.weekdaysOnly)
  return { label: peak ? labels.peak : labels.offPeak, peak }
}

export function mergeBadges(states: Array<BadgeState | undefined>): BadgeState | undefined {
  let result: BadgeState | undefined
  for (const state of states) {
    if (!state) continue
    if (!result) {
      result = state
      continue
    }
    if (state.peak && !result.peak) result = state
  }
  return result
}

export type ClockRule = Pick<ResolvedModelRule, "windows" | "weekdaysOnly">

const MINUTE_MS = 60_000
const HOUR_MINUTES = 60
const DAY_MINUTES = 24 * HOUR_MINUTES

// Formats the remaining time to a badge transition as a compact suffix:
// `<1m`, `45m`, `2h`, `2h15`, or `1d 4h`. Minutes are dropped once days show.
export function formatCountdown(until: number, now: Date): string | undefined {
  const remaining = until - now.getTime()
  if (!Number.isFinite(remaining) || remaining <= 0) return undefined
  const minutes = Math.floor(remaining / MINUTE_MS)
  if (minutes < 1) return "<1m"
  if (minutes < HOUR_MINUTES) return `${minutes}m`
  if (minutes < DAY_MINUTES) {
    const hours = Math.floor(minutes / HOUR_MINUTES)
    const rest = minutes % HOUR_MINUTES
    return rest === 0 ? `${hours}h` : `${hours}h${String(rest).padStart(2, "0")}`
  }
  const days = Math.floor(minutes / DAY_MINUTES)
  const hours = Math.floor((minutes % DAY_MINUTES) / HOUR_MINUTES)
  return hours === 0 ? `${days}d` : `${days}d ${hours}h`
}

// Shared by the TUI and desktop adapters: the label followed by the countdown
// to the next transition, when enabled and known.
export function badgeLabel(state: BadgeState | undefined, now: Date, showCountdown: boolean): string {
  if (!state) return ""
  const countdown =
    showCountdown && state.until !== undefined ? formatCountdown(state.until, now) : undefined
  return [state.label, countdown].filter(Boolean).join(" ")
}

// A week of candidates is enough: every rule repeats weekly, and the longest
// weekdays-only gap (Friday evening to Monday morning) is under three days.
const CANDIDATE_DAYS = 8

// The aggregate badge is peak when any tracked rule is peak. Its next change
// therefore happens at a window boundary (or a UTC midnight, when `weekdaysOnly`
// turns peak off across a weekend or ends an overnight window). Looking only at
// the earliest or latest per-model boundary would be wrong: one model can leave
// peak at 04:00 and return at 06:00 while another stays peak until 10:00.
export function nextBadgeChange(now: Date, rules: readonly ClockRule[]): Date | undefined {
  if (rules.length === 0) return undefined
  const start = new Date(Math.floor(now.getTime() / MINUTE_MS) * MINUTE_MS)
  const isPeak = (time: Date) => rules.some((rule) => isPeakUtc(time, rule.windows, rule.weekdaysOnly))
  const current = isPeak(start)

  const candidates = new Set<number>()
  const midnight = new Date(start)
  midnight.setUTCHours(0, 0, 0, 0)
  for (let day = 0; day < CANDIDATE_DAYS; day++) {
    const dayStart = Date.UTC(
      midnight.getUTCFullYear(),
      midnight.getUTCMonth(),
      midnight.getUTCDate() + day,
    )
    candidates.add(dayStart)
    for (const rule of rules) {
      for (const window of rule.windows) {
        candidates.add(dayStart + window.start * MINUTE_MS)
        candidates.add(dayStart + window.end * MINUTE_MS)
      }
    }
  }

  const times = [...candidates].filter((time) => time > start.getTime()).sort((a, b) => a - b)
  for (const time of times) {
    if (isPeak(new Date(time)) !== current) return new Date(time)
  }
  return undefined
}

const PREVIOUS_CANDIDATE_DAYS = 10

// The start of the current aggregate peak/off-peak segment: the latest
// configured boundary at or before `now` where the state entered its current
// value. Mirrors nextBadgeChange so the Desktop ring can show the elapsed
// share of the segment. Undefined when the schedule never changes (no rules or
// a permanently fixed state).
export function previousBadgeChange(now: Date, rules: readonly ClockRule[]): Date | undefined {
  if (rules.length === 0) return undefined
  const nowMs = now.getTime()
  const isPeak = (time: Date) => rules.some((rule) => isPeakUtc(time, rule.windows, rule.weekdaysOnly))
  const current = isPeak(now)

  const candidates = new Set<number>()
  const midnight = new Date(nowMs)
  midnight.setUTCHours(0, 0, 0, 0)
  for (let day = -PREVIOUS_CANDIDATE_DAYS; day <= 0; day++) {
    const dayStart = Date.UTC(
      midnight.getUTCFullYear(),
      midnight.getUTCMonth(),
      midnight.getUTCDate() + day,
    )
    candidates.add(dayStart)
    for (const rule of rules) {
      for (const window of rule.windows) {
        candidates.add(dayStart + window.start * MINUTE_MS)
        candidates.add(dayStart + window.end * MINUTE_MS)
      }
    }
  }

  const times = [...candidates].filter((time) => time <= nowMs).sort((a, b) => a - b)
  let result: number | undefined
  for (const time of times) {
    const at = new Date(time)
    if (isPeak(at) !== current) continue
    if (isPeak(new Date(time - 1)) === current) continue
    result = time
  }
  return result === undefined ? undefined : new Date(result)
}

export type BadgeModelsInput = {
  now: Date
  rules: RuleSet
  labels: { peak: string; offPeak: string }
  main: ModelRef | undefined
  subagents: readonly ModelRef[]
  alwaysShow: boolean
}

// The deduplicated rules that contribute to a badge, in main-then-subagent
// order. Shared with the Desktop presentation helpers that draw the schedule
// timeline and tooltip; keeping one source avoids drift between the state and
// the schedule it describes.
export function modelRulesFor(input: BadgeModelsInput): ResolvedModelRule[] {
  const rules: ResolvedModelRule[] = []
  const seen = new Set<ResolvedModelRule>()
  function add(rule: ResolvedModelRule | undefined): void {
    if (!rule || seen.has(rule)) return
    seen.add(rule)
    rules.push(rule)
  }

  if (input.main) {
    add(
      matchRule(input.rules, modelKey(input.main.providerID, input.main.id)) ??
        (input.alwaysShow ? input.rules.fallback : undefined),
    )
  }
  for (const child of input.subagents) {
    add(matchRule(input.rules, modelKey(child.providerID, child.id)))
  }
  return rules
}

// Shared by the TUI and desktop adapters: the main model follows `alwaysShow`;
// a running subagent only contributes when it matches a configured rule.
export function badgeForModelsWithRules(input: BadgeModelsInput): {
  state: BadgeState | undefined
  rules: readonly ResolvedModelRule[]
} {
  const rules = modelRulesFor(input)
  const states: BadgeState[] = []
  for (const rule of rules) {
    const state = badgeFor(input.now, rule, input.labels)
    if (state) states.push(state)
  }

  const merged = mergeBadges(states)
  if (!merged) return { state: undefined, rules }
  const until = nextBadgeChange(input.now, rules)
  const since = previousBadgeChange(input.now, rules)
  const state: BadgeState = {
    ...merged,
    ...(since ? { since: since.getTime() } : {}),
    ...(until ? { until: until.getTime() } : {}),
  }
  return { state, rules }
}

export function badgeForModels(input: BadgeModelsInput): BadgeState | undefined {
  return badgeForModelsWithRules(input).state
}

// Walks the descendant tree of a session and returns the models of the
// running subagents. The model callback lets each adapter decide how to read
// (and cache) a child's model.
export function runningSubagentRefs(input: {
  sessionID: string
  family: (sessionID: string) => readonly string[]
  status: (sessionID: string) => "idle" | "running"
  model: (sessionID: string) => ModelRef | undefined
}): ModelRef[] {
  const refs: ModelRef[] = []
  const seen = new Set<string>()
  const stack: string[] = [...input.family(input.sessionID)]
  while (stack.length > 0) {
    const id = stack.pop()
    if (!id || seen.has(id)) continue
    seen.add(id)
    if (input.status(id) === "running") {
      const model = input.model(id)
      if (model) refs.push(model)
    }
    // `family` may return every descendant already; recursing keeps nested
    // subagents covered if it only returns direct children. `seen` caps it.
    for (const nested of input.family(id)) {
      if (!seen.has(nested)) stack.push(nested)
    }
  }
  return refs
}
