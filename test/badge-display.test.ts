import { describe, expect, test } from "bun:test"
import {
  badgeColor,
  formatBadgeTooltip,
  formatLocalClock,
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
