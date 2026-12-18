// Pure badge presentation helpers shared by the Desktop slots and unit tests.
// Keep this module free of host, Node, Bun and DOM globals.

import type { BadgeState, ClockRule, MinuteWindow } from "./core"

export type BadgeColor = "status-warning" | "text-muted"
export type UtcOffsetLookup = (ms: number) => number

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const
const MINUTES_PER_DAY = 24 * 60

/** A non-wrapping segment of the 24 h UTC day, in minute offsets from midnight. */
export type TimelineWindow = { start: number; end: number }

/** The schedule drawn by the tooltip, Home strip and Settings timeline. */
export type BadgeSchedule = {
  readonly windows: readonly TimelineWindow[]
  readonly weekdaysOnly: boolean
  readonly windowCount: number
}

/**
 * Applies a 0..1 alpha to a `#RRGGBB` or `#RRGGBBAA` theme color and returns
 * `#RRGGBBAA`. Theme.Resolve gives `#RRGGBBAA`, which lets tinted fills follow
 * the active light/dark theme instead of hardcoded CSS colors.
 */
export function withAlpha(color: string, alpha: number): string {
  const match = /^#([0-9a-fA-F]{6})(?:[0-9a-fA-F]{2})?$/.exec(color)
  if (!match) return color
  const clamped = Math.max(0, Math.min(1, Number.isFinite(alpha) ? alpha : 1))
  const byte = Math.round(clamped * 255)
    .toString(16)
    .padStart(2, "0")
  return `#${match[1]}${byte}`
}

function localDate(ms: number, utcOffsetSeconds: number): Date {
  return new Date(ms + utcOffsetSeconds * 1000)
}

export function badgeColor(state: BadgeState | undefined): BadgeColor {
  return state?.peak ? "status-warning" : "text-muted"
}

export function formatLocalClock(ms: number, utcOffsetSeconds: number): string {
  const date = localDate(ms, utcOffsetSeconds)
  const hours = String(date.getUTCHours()).padStart(2, "0")
  const minutes = String(date.getUTCMinutes()).padStart(2, "0")
  return `${hours}:${minutes}`
}

function localDateKey(ms: number, utcOffsetSeconds: number): string {
  const date = localDate(ms, utcOffsetSeconds)
  return `${date.getUTCFullYear()}-${date.getUTCMonth()}-${date.getUTCDate()}`
}

function localWeekday(ms: number, utcOffsetSeconds: number): string {
  return WEEKDAYS[localDate(ms, utcOffsetSeconds).getUTCDay()] ?? ""
}

/**
 * Formats a transition clock in a fixed lookup's clock. A weekday prefix
 * appears only when the transition is not later on the same local day.
 */
export function formatTransitionClock(
  untilMs: number,
  nowMs: number,
  utcOffset: UtcOffsetLookup,
): string {
  const untilOffset = utcOffset(untilMs)
  const time = formatLocalClock(untilMs, untilOffset)
  const sameDay = localDateKey(untilMs, untilOffset) === localDateKey(nowMs, utcOffset(nowMs))
  return sameDay ? time : `${localWeekday(untilMs, untilOffset)} ${time}`
}

/**
 * Formats the next transition in the user's local clock. A weekday prefix
 * appears only when the transition is not later on the same local day.
 */
export function formatBadgeTooltip(
  state: BadgeState | undefined,
  nowMs: number,
  utcOffset: UtcOffsetLookup,
): string | undefined {
  if (!state) return undefined
  const base = state.peak ? "Peak" : "Off-peak"
  if (state.until === undefined) return base
  return `${base} until ${formatTransitionClock(state.until, nowMs, utcOffset)}`
}

/** Whole minutes left until a transition, clamped at zero. */
export function remainingMinutes(untilMs: number, nowMs: number): number | undefined {
  const remaining = untilMs - nowMs
  if (!Number.isFinite(remaining)) return undefined
  return Math.max(0, Math.floor(remaining / 60_000))
}

/** A readable remaining duration for the rich tooltip: `2h 15m`, `45m`, `1d 4h`. */
export function formatRemainingLong(untilMs: number, nowMs: number): string | undefined {
  const remaining = untilMs - nowMs
  if (!Number.isFinite(remaining) || remaining <= 0) return undefined
  const minutes = Math.floor(remaining / 60_000)
  if (minutes < 1) return "<1m"
  if (minutes < 60) return `${minutes}m`
  if (minutes < MINUTES_PER_DAY) {
    const hours = Math.floor(minutes / 60)
    const rest = minutes % 60
    return rest === 0 ? `${hours}h` : `${hours}h ${rest}m`
  }
  const days = Math.floor(minutes / MINUTES_PER_DAY)
  const hours = Math.floor((minutes % MINUTES_PER_DAY) / 60)
  return hours === 0 ? `${days}d` : `${days}d ${hours}h`
}

/**
 * Elapsed share of the current peak/off-peak segment, as a 0..100 percentage
 * for `ui.progressCircle`. Undefined when either boundary is unknown.
 */
export function elapsedPercentage(
  sinceMs: number | undefined,
  untilMs: number | undefined,
  nowMs: number,
): number | undefined {
  if (sinceMs === undefined || untilMs === undefined) return undefined
  if (!Number.isFinite(sinceMs) || !Number.isFinite(untilMs) || !Number.isFinite(nowMs)) return undefined
  const total = untilMs - sinceMs
  if (total <= 0) return undefined
  return Math.max(0, Math.min(100, ((nowMs - sinceMs) / total) * 100))
}

/**
 * Converts configured windows (which may wrap midnight, or cover a full day
 * when start === end) into merged, non-wrapping intervals over 00:00..24:00.
 */
export function timelineWindows(windows: readonly MinuteWindow[]): TimelineWindow[] {
  const intervals: TimelineWindow[] = []
  for (const window of windows) {
    if (!Number.isFinite(window.start) || !Number.isFinite(window.end)) continue
    const start = Math.max(0, Math.min(MINUTES_PER_DAY, window.start))
    const end = Math.max(0, Math.min(MINUTES_PER_DAY, window.end))
    if (start === end) {
      intervals.push({ start: 0, end: MINUTES_PER_DAY })
    } else if (end < start) {
      intervals.push({ start, end: MINUTES_PER_DAY })
      intervals.push({ start: 0, end })
    } else {
      intervals.push({ start, end })
    }
  }
  intervals.sort((a, b) => a.start - b.start || a.end - b.end)
  const merged: TimelineWindow[] = []
  for (const interval of intervals) {
    if (interval.end <= interval.start) continue
    const last = merged[merged.length - 1]
    if (last && interval.start <= last.end) {
      last.end = Math.max(last.end, interval.end)
    } else {
      merged.push({ ...interval })
    }
  }
  return merged
}

export function scheduleFromMinuteWindows(
  windows: readonly MinuteWindow[],
  weekdaysOnly: boolean,
): BadgeSchedule {
  const merged = timelineWindows(windows)
  return { windows: merged, weekdaysOnly, windowCount: merged.length }
}

/** Union of every contributing rule's windows for display. */
export function scheduleFromRules(rules: readonly ClockRule[]): BadgeSchedule {
  const windows = timelineWindows(rules.flatMap((rule) => rule.windows))
  const weekdaysOnly = rules.length > 0 && rules.every((rule) => rule.weekdaysOnly)
  return { windows, weekdaysOnly, windowCount: windows.length }
}

/** UTC minute-of-day including seconds as a fraction, for the `now` marker. */
export function utcMinuteOfDay(ms: number): number {
  const date = new Date(ms)
  return date.getUTCHours() * 60 + date.getUTCMinutes() + date.getUTCSeconds() / 60
}

/** Converts a minute-of-day to a horizontal point offset in a track. */
export function timelinePoint(minute: number, width: number): number {
  const clamped = Math.max(0, Math.min(MINUTES_PER_DAY, minute))
  return (clamped / MINUTES_PER_DAY) * width
}
