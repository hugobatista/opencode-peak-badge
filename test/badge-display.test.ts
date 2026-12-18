import { describe, expect, test } from "bun:test"
import {
  badgeColor,
  elapsedPercentage,
  formatBadgeTooltip,
  formatLocalClock,
  formatRemainingLong,
  formatTransitionClock,
  remainingMinutes,
  scheduleFromMinuteWindows,
  scheduleFromRules,
  timelinePoint,
  timelineWindows,
  utcMinuteOfDay,
  withAlpha,
} from "../gui/lib/badge-display"

const at = (iso: string) => Date.parse(iso)
const utc = () => 0

describe("badge display helpers", () => {
  test("peak uses the semantic warning color and off-peak muted text", () => {
    expect(badgeColor({ label: "[PEAK]", peak: true })).toBe("status-warning")
    expect(badgeColor({ label: "[OFF-PEAK]", peak: false })).toBe("text-muted")
    expect(badgeColor(undefined)).toBe("text-muted")
  })

  test("tooltip omits a transition when none is known", () => {
    expect(formatBadgeTooltip(undefined, at("2026-09-07T08:30:00Z"), utc)).toBeUndefined()
    expect(formatBadgeTooltip({ label: "[PEAK]", peak: true }, at("2026-09-07T08:30:00Z"), utc)).toBe(
      "Peak",
    )
    expect(
      formatBadgeTooltip({ label: "[OFF-PEAK]", peak: false }, at("2026-09-07T08:30:00Z"), utc),
    ).toBe("Off-peak")
  })

  test("same local day omits the weekday", () => {
    expect(
      formatBadgeTooltip(
        { label: "[PEAK]", peak: true, until: at("2026-09-07T10:00:00Z") },
        at("2026-09-07T08:30:00Z"),
        utc,
      ),
    ).toBe("Peak until 10:00")
  })

  test("a later local day includes the weekday", () => {
    expect(
      formatBadgeTooltip(
        { label: "[OFF-PEAK]", peak: false, until: at("2026-09-14T01:00:00Z") },
        at("2026-09-07T12:00:00Z"),
        utc,
      ),
    ).toBe("Off-peak until Mon 01:00")
  })

  test("the UTC offset shifts the local clock and day boundary", () => {
    const now = at("2026-09-07T23:30:00Z")
    const until = at("2026-09-08T01:00:00Z")
    expect(
      formatBadgeTooltip(
        { label: "[PEAK]", peak: true, until },
        now,
        () => 3600,
      ),
    ).toBe("Peak until 02:00")
    expect(
      formatBadgeTooltip(
        { label: "[PEAK]", peak: true, until },
        now,
        utc,
      ),
    ).toBe("Peak until Tue 01:00")
    expect(formatLocalClock(until, -5 * 3600)).toBe("20:00")
  })
})


describe("theme tinting", () => {
  test("withAlpha applies an 8-bit alpha to resolved theme colors", () => {
    expect(withAlpha("#112233", 0.5)).toBe("#11223380")
    expect(withAlpha("#11223344", 1)).toBe("#112233ff")
    expect(withAlpha("#112233ff", 0)).toBe("#11223300")
    expect(withAlpha("#112233ff", 2)).toBe("#112233ff")
    expect(withAlpha("#112233ff", -1)).toBe("#11223300")
    expect(withAlpha("#112233ff", Number.NaN)).toBe("#112233ff")
  })

  test("non-hex values pass through unchanged", () => {
    expect(withAlpha("status-warning", 0.5)).toBe("status-warning")
    expect(withAlpha("#abc", 0.5)).toBe("#abc")
  })
})

describe("progress and remaining helpers", () => {
  test("elapsedPercentage measures the current segment and clamps", () => {
    const since = at("2026-09-07T06:00:00Z")
    const until = at("2026-09-07T10:00:00Z")
    expect(elapsedPercentage(since, until, at("2026-09-07T08:30:00Z"))).toBe(62.5)
    expect(elapsedPercentage(since, until, since)).toBe(0)
    expect(elapsedPercentage(since, until, until)).toBe(100)
    expect(elapsedPercentage(since, until, since - 1000)).toBe(0)
    expect(elapsedPercentage(since, until, until + 1000)).toBe(100)
  })

  test("elapsedPercentage needs both boundaries and a positive span", () => {
    const now = at("2026-09-07T08:30:00Z")
    expect(elapsedPercentage(undefined, at("2026-09-07T10:00:00Z"), now)).toBeUndefined()
    expect(elapsedPercentage(at("2026-09-07T06:00:00Z"), undefined, now)).toBeUndefined()
    expect(elapsedPercentage(now, now, now)).toBeUndefined()
    expect(elapsedPercentage(at("2026-09-07T11:00:00Z"), at("2026-09-07T10:00:00Z"), now)).toBeUndefined()
    expect(elapsedPercentage(Number.NaN, at("2026-09-07T10:00:00Z"), now)).toBeUndefined()
  })

  test("remainingMinutes floors and clamps at zero", () => {
    const now = at("2026-09-07T08:30:00Z")
    expect(remainingMinutes(now + 135 * 60_000, now)).toBe(135)
    expect(remainingMinutes(now + 59_000, now)).toBe(0)
    expect(remainingMinutes(now, now)).toBe(0)
    expect(remainingMinutes(now - 1000, now)).toBe(0)
    expect(remainingMinutes(Number.NaN, now)).toBeUndefined()
  })

  test("formatRemainingLong writes readable durations", () => {
    const now = at("2026-09-07T08:30:00Z")
    const after = (minutes: number) => formatRemainingLong(now + minutes * 60_000, now)
    expect(after(0)).toBeUndefined()
    expect(formatRemainingLong(now - 1000, now)).toBeUndefined()
    expect(formatRemainingLong(now + 30_000, now)).toBe("<1m")
    expect(after(45)).toBe("45m")
    expect(after(60)).toBe("1h")
    expect(after(135)).toBe("2h 15m")
    expect(after(24 * 60)).toBe("1d")
    expect(after(28 * 60)).toBe("1d 4h")
  })
})

describe("timeline helpers", () => {
  test("merges adjacent and overlapping windows", () => {
    expect(
      timelineWindows([
        { start: 360, end: 600 },
        { start: 60, end: 240 },
        { start: 200, end: 300 },
        { start: 300, end: 400 },
      ]),
    ).toEqual([{ start: 60, end: 600 }])
    expect(timelineWindows([{ start: 60, end: 240 }, { start: 240, end: 600 }])).toEqual([
      { start: 60, end: 600 },
    ])
    expect(timelineWindows([{ start: 60, end: 240 }, { start: 60, end: 240 }])).toEqual([
      { start: 60, end: 240 },
    ])
  })

  test("splits wrap-midnight windows and expands a full day", () => {
    expect(timelineWindows([{ start: 1380, end: 120 }])).toEqual([
      { start: 0, end: 120 },
      { start: 1380, end: 1440 },
    ])
    expect(timelineWindows([{ start: 0, end: 0 }])).toEqual([{ start: 0, end: 1440 }])
    expect(timelineWindows([{ start: 600, end: 660 }, { start: 0, end: 0 }])).toEqual([
      { start: 0, end: 1440 },
    ])
  })

  test("drops non-finite and empty windows", () => {
    expect(timelineWindows([])).toEqual([])
    expect(
      timelineWindows([
        { start: Number.NaN, end: 10 },
        { start: 10, end: Number.POSITIVE_INFINITY },
      ]),
    ).toEqual([])
  })

  test("schedule builders expose merged windows and the flag", () => {
    expect(scheduleFromMinuteWindows([{ start: 60, end: 240 }], true)).toEqual({
      windows: [{ start: 60, end: 240 }],
      weekdaysOnly: true,
      windowCount: 1,
    })
    const rules = [
      { windows: [{ start: 60, end: 240 }], weekdaysOnly: true },
      { windows: [{ start: 360, end: 600 }], weekdaysOnly: false },
    ]
    expect(scheduleFromRules(rules)).toEqual({
      windows: [
        { start: 60, end: 240 },
        { start: 360, end: 600 },
      ],
      weekdaysOnly: false,
      windowCount: 2,
    })
    expect(scheduleFromRules([])).toEqual({ windows: [], weekdaysOnly: false, windowCount: 0 })
  })

  test("now markers convert UTC time to a minute and point offset", () => {
    expect(utcMinuteOfDay(at("2026-09-07T07:45:00Z"))).toBe(465)
    expect(utcMinuteOfDay(at("2026-09-07T07:45:30Z"))).toBe(465.5)
    expect(timelinePoint(0, 300)).toBe(0)
    expect(timelinePoint(720, 300)).toBe(150)
    expect(timelinePoint(465, 300)).toBe(96.875)
    expect(timelinePoint(1440, 300)).toBe(300)
    expect(timelinePoint(-10, 300)).toBe(0)
    expect(timelinePoint(2000, 300)).toBe(300)
  })
})

describe("transition clock", () => {
  test("formats same-day and cross-day clocks, with UTC as offset zero", () => {
    expect(formatTransitionClock(at("2026-09-07T10:00:00Z"), at("2026-09-07T08:30:00Z"), utc)).toBe(
      "10:00",
    )
    expect(formatTransitionClock(at("2026-09-14T01:00:00Z"), at("2026-09-07T08:30:00Z"), utc)).toBe(
      "Mon 01:00",
    )
    expect(
      formatTransitionClock(at("2026-09-08T01:00:00Z"), at("2026-09-07T23:30:00Z"), () => 3600),
    ).toBe("02:00")
  })
})
