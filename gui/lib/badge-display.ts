// Pure badge presentation helpers shared by the Desktop slots and unit tests.
// Keep this module free of host, Node, Bun and DOM globals.

import type { BadgeState } from "./core"

export type BadgeColor = "status-warning" | "text-muted"
export type UtcOffsetLookup = (ms: number) => number

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const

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
  const untilOffset = utcOffset(state.until)
  const time = formatLocalClock(state.until, untilOffset)
  const sameDay = localDateKey(state.until, untilOffset) === localDateKey(nowMs, utcOffset(nowMs))
  if (sameDay) return `${base} until ${time}`
  return `${base} until ${localWeekday(state.until, untilOffset)} ${time}`
}
