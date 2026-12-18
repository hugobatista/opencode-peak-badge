import {
  DEFAULT_MODELS,
  DEFAULT_WINDOWS,
  isValidModelEntry,
  parseHHMM,
  resolveRules,
  type ModelEntryObject,
  type ModelEntrySpec,
  type RuleSet,
  type WindowSpec,
} from "./core"

/**
 * The settings shared by the TUI and the desktop app. `models` keeps one raw
 * line per entry so the editors can round-trip exact ids, regexes and JSON
 * objects without a second shape. `pollSeconds` and `fakeTime` stay raw for the
 * same reason; resolveSettings normalizes them for the badge.
 */
export type BadgeStyle = "pill" | "compact" | "text"

export const BADGE_STYLES: readonly BadgeStyle[] = ["pill", "compact", "text"]

export function isBadgeStyle(value: unknown): value is BadgeStyle {
  return value === "pill" || value === "compact" || value === "text"
}

export function formatBadgeStyle(style: BadgeStyle): string {
  return style === "pill" ? "Pill" : style === "compact" ? "Compact" : "Text only"
}

export type PeakBadgeSettings = {
  enabled: boolean
  models: string[]
  windows: WindowSpec[]
  weekdaysOnly: boolean
  pollSeconds: string
  labelPeak: string
  labelOffPeak: string
  subagents: boolean
  alwaysShow: boolean
  /** Desktop badge appearance. */
  style: BadgeStyle
  /** Append the detected provider/model to the badge. */
  showModel: boolean
  /** Append the time until the next peak/off-peak change to the badge. */
  showCountdown: boolean
  /** Desktop: draw the elapsed share of the current window as a progress ring. */
  showRing: boolean
  /** Desktop: gently pulse the status dot while in peak. */
  pulse: boolean
  /** Write `[peak-badge]` diagnostic lines to the server log file. */
  debug: boolean
  fakeTime: string
}

/** The normalized values a badge needs, derived from PeakBadgeSettings. */
export type ResolvedSettings = {
  enabled: boolean
  rules: RuleSet
  labels: { peak: string; offPeak: string }
  pollSeconds: number
  subagents: boolean
  alwaysShow: boolean
  style: BadgeStyle
  showModel: boolean
  showCountdown: boolean
  showRing: boolean
  pulse: boolean
  debug: boolean
  fakeTime: string | undefined
}

export const DEFAULT_POLL_SECONDS = 10

export const DEFAULT_SETTINGS: PeakBadgeSettings = {
  enabled: true,
  models: modelLines(DEFAULT_MODELS),
  windows: DEFAULT_WINDOWS.map(([start, end]): WindowSpec => [start, end]),
  weekdaysOnly: true,
  pollSeconds: String(DEFAULT_POLL_SECONDS),
  labelPeak: "[PEAK]",
  labelOffPeak: "[OFF-PEAK]",
  subagents: true,
  alwaysShow: false,
  style: "pill",
  showModel: false,
  showCountdown: false,
  showRing: true,
  pulse: true,
  debug: false,
  fakeTime: "",
}

/** A fresh copy of the built-in settings, safe for an editor to mutate. */
export function defaultSettings(): PeakBadgeSettings {
  return {
    ...DEFAULT_SETTINGS,
    models: [...DEFAULT_SETTINGS.models],
    windows: DEFAULT_SETTINGS.windows.map(([start, end]): WindowSpec => [start, end]),
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function isWindowSpec(value: unknown): value is WindowSpec {
  return (
    Array.isArray(value) &&
    value.length === 2 &&
    typeof value[0] === "string" &&
    typeof value[1] === "string"
  )
}

function isWindowList(value: unknown): value is WindowSpec[] {
  return Array.isArray(value) && value.every(isWindowSpec)
}

/**
 * Fills missing or invalid fields with defaults. Used by the server when it
 * reads storage and by both clients when they receive an RPC payload, so a
 * partial or older value can never break a badge.
 */
export function sanitizeSettings(value: unknown): PeakBadgeSettings {
  const next = defaultSettings()
  if (!isRecord(value)) return next

  if (typeof value.enabled === "boolean") next.enabled = value.enabled
  if (Array.isArray(value.models) && value.models.every((entry) => typeof entry === "string")) {
    next.models = [...value.models]
  }
  if (isWindowList(value.windows)) {
    next.windows = value.windows.map(([start, end]): WindowSpec => [start, end])
  }
  if (typeof value.weekdaysOnly === "boolean") next.weekdaysOnly = value.weekdaysOnly
  if (typeof value.pollSeconds === "string") next.pollSeconds = value.pollSeconds
  if (typeof value.labelPeak === "string") next.labelPeak = value.labelPeak
  if (typeof value.labelOffPeak === "string") next.labelOffPeak = value.labelOffPeak
  if (typeof value.subagents === "boolean") next.subagents = value.subagents
  if (typeof value.alwaysShow === "boolean") next.alwaysShow = value.alwaysShow
  if (isBadgeStyle(value.style)) next.style = value.style
  // Before 0.7.0 `debug` meant "show the model in the badge"; the new `debug`
  // is logging. A stored object without `showModel` is the old shape.
  if (typeof value.showModel === "boolean") {
    next.showModel = value.showModel
    if (typeof value.debug === "boolean") next.debug = value.debug
  } else if (typeof value.debug === "boolean") {
    next.showModel = value.debug
  }
  if (typeof value.showCountdown === "boolean") next.showCountdown = value.showCountdown
  if (typeof value.showRing === "boolean") next.showRing = value.showRing
  if (typeof value.pulse === "boolean") next.pulse = value.pulse
  if (typeof value.fakeTime === "string") next.fakeTime = value.fakeTime

  return next
}

/** Reads the `{ settings }` envelope used by the RPC methods and event. */
export function settingsFromEnvelope(value: unknown): PeakBadgeSettings {
  return sanitizeSettings(isRecord(value) ? value.settings : undefined)
}

/** Normalizes stored settings for both badge adapters. */
export function resolveSettings(settings: PeakBadgeSettings): ResolvedSettings {
  const poll = Number(settings.pollSeconds)
  return {
    enabled: settings.enabled,
    rules: resolveRules({
      models: parseModelLines(settings.models),
      windows: settings.windows,
      weekdaysOnly: settings.weekdaysOnly,
    }),
    labels: { peak: settings.labelPeak, offPeak: settings.labelOffPeak },
    pollSeconds: Number.isFinite(poll) && poll >= 1 ? poll : DEFAULT_POLL_SECONDS,
    subagents: settings.subagents,
    alwaysShow: settings.alwaysShow,
    style: isBadgeStyle(settings.style) ? settings.style : DEFAULT_SETTINGS.style,
    showModel: settings.showModel,
    showCountdown: settings.showCountdown,
    showRing: settings.showRing,
    pulse: settings.pulse,
    debug: settings.debug,
    fakeTime: settings.fakeTime.trim() || undefined,
  }
}

/** Serializes model entries into one editable line each. */
export function modelLines(entries: readonly ModelEntrySpec[]): string[] {
  return entries.map((entry) => (typeof entry === "string" ? entry : JSON.stringify(entry)))
}

/**
 * Parses one editable model line. Strings are exact ids or `re:` patterns;
 * lines starting with `{` are JSON objects with `id` or `pattern`, plus
 * optional `windows` and `weekdaysOnly`. Invalid JSON, a JSON array, or an
 * object without a usable id/pattern yields undefined.
 */
export function parseModelLine(line: string): ModelEntrySpec | undefined {
  const text = line.trim()
  if (!text) return undefined
  if (!text.startsWith("{") && !text.startsWith("[")) return text

  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    // A line that starts like JSON but does not parse is an invalid entry.
    return undefined
  }
  if (!isRecord(value)) return undefined

  const pattern = typeof value.pattern === "string" && value.pattern.trim() ? value.pattern.trim() : undefined
  const id = typeof value.id === "string" && value.id.trim() ? value.id.trim() : undefined
  if (!pattern && !id) return undefined

  let windows: WindowSpec[] | undefined
  if (value.windows !== undefined) {
    if (!isWindowList(value.windows)) return undefined
    windows = value.windows.map(([start, end]): WindowSpec => [start, end])
  }
  if (value.weekdaysOnly !== undefined && typeof value.weekdaysOnly !== "boolean") return undefined
  const weekdaysOnly = typeof value.weekdaysOnly === "boolean" ? value.weekdaysOnly : undefined

  const entry: ModelEntryObject = pattern
    ? {
        pattern,
        ...(windows !== undefined ? { windows } : {}),
        ...(weekdaysOnly !== undefined ? { weekdaysOnly } : {}),
      }
    : {
        id: id!,
        ...(windows !== undefined ? { windows } : {}),
        ...(weekdaysOnly !== undefined ? { weekdaysOnly } : {}),
      }
  return entry
}

/** Parses the editable lines, dropping entries that are not valid shapes. */
export function parseModelLines(lines: readonly string[]): ModelEntrySpec[] {
  const entries: ModelEntrySpec[] = []
  for (const line of lines) {
    const entry = parseModelLine(line)
    if (entry !== undefined) entries.push(entry)
  }
  return entries
}

export function isHHMM(value: string): boolean {
  return parseHHMM(value) !== undefined
}

export function isWindowValid(window: WindowSpec): boolean {
  return isHHMM(window[0]) && isHHMM(window[1])
}

/**
 * A model line is valid when its shape parses, its regex/id is usable, and any
 * per-entry windows use HH:MM. Exact ids are accepted as-is; a regex with a
 * typo is reported so the badge does not silently stop matching.
 */
export function isValidModelLine(line: string): boolean {
  const entry = parseModelLine(line)
  if (entry === undefined || !isValidModelEntry(entry)) return false
  if (typeof entry === "object" && entry.windows && !entry.windows.every(isWindowValid)) return false
  return true
}

export function isValidPollSeconds(raw: string): boolean {
  const value = Number(raw)
  return raw.trim() !== "" && Number.isFinite(value) && value >= 1
}

export function isValidFakeTime(raw: string): boolean {
  if (!raw.trim()) return true
  return !Number.isNaN(new Date(raw).getTime())
}

export function formatWindows(windows: readonly WindowSpec[]): string {
  if (windows.length === 0) return "none"
  return windows.map(([start, end]) => `${start} - ${end}`).join(", ")
}

export function formatModels(models: readonly string[]): string {
  if (models.length === 0) return "none"
  const shown = models.slice(0, 2).join(", ")
  return models.length > 2 ? `${shown}, ...` : shown
}

export function onOff(value: boolean): string {
  return value ? "on" : "off"
}
