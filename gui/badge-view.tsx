// Shared Psychoscript drawing for the Desktop badge: the tinted pill (or
// compact/text forms), the 24 h timeline bar, and the rich tooltip. Colors are
// resolved from semantic theme tokens so light and dark follow the app.

import type { BadgePresentation } from "./badge"
import {
  timelinePoint,
  utcMinuteOfDay,
  withAlpha,
  type TimelineWindow,
} from "./lib/badge-display"
import type { PeakBadgeSettings } from "./lib/settings"

type Hex = `#${string}`

export type BadgePalette = {
  readonly peak: Hex
  readonly peakFill: [Hex, Hex]
  readonly peakBorder: Hex
  readonly peakTrack: Hex
  readonly off: Hex
  readonly offFill: [Hex, Hex]
  readonly offBorder: Hex
  readonly offTrack: Hex
  readonly textStrong: Hex
  readonly textWeak: Hex
  readonly textWeaker: Hex
  readonly border: Hex
  readonly divider: Hex
  readonly track: Hex
  readonly surface2: Hex
  readonly now: Hex
}

function tint(color: string, alpha: number): Hex {
  return withAlpha(color, alpha) as Hex
}

export function createBadgePalette(Theme: ThemeService): BadgePalette {
  const resolve = (color: Color): Hex => Theme.Resolve(color) as Hex
  const peak = resolve("status-warning")
  const off = resolve("text-muted")
  const textStrong = resolve("text-strong")
  const textWeak = resolve("text-weak")
  const textWeaker = resolve("text-weaker")
  return {
    peak,
    peakFill: [tint(peak, 0.16), tint(peak, 0.055)],
    peakBorder: tint(peak, 0.34),
    peakTrack: tint(peak, 0.22),
    off,
    offFill: [tint(off, 0.06), tint(off, 0.02)],
    offBorder: tint(off, 0.22),
    offTrack: tint(off, 0.18),
    textStrong,
    textWeak,
    textWeaker,
    border: resolve("border-base"),
    divider: tint(textWeak, 0.16),
    track: tint(textWeak, 0.16),
    surface2: resolve("surface-2"),
    now: textStrong,
  }
}

export type BadgeChipModel = {
  readonly text: string
  readonly label: string
  readonly modelKey?: string
  readonly countdown?: string
  readonly countdownValue?: number
  readonly peak: boolean
  readonly progress?: number
  readonly hasState: boolean
}

export type BadgeChipOptions = {
  readonly settings: Pick<
    PeakBadgeSettings,
    "style" | "showRing" | "showCountdown" | "showModel" | "pulse"
  >
  readonly palette: BadgePalette
  readonly reducedMotion: boolean
  readonly dense?: boolean
  readonly compact?: boolean
  readonly animateState?: boolean
  readonly keyPrefix?: string
  readonly label?: string
}

export function renderBadgeChip(model: BadgeChipModel, options: BadgeChipOptions): UiNode {
  const { settings, palette, reducedMotion } = options
  const dense = options.dense === true
  const compact = options.compact === true
  const style = settings.style
  const motion = !reducedMotion
  const animateState = options.animateState !== false && motion
  const keyPrefix = options.keyPrefix ?? "peak-badge-chip"
  const color = model.peak ? palette.peak : palette.off
  const border = model.peak ? palette.peakBorder : palette.offBorder
  const gradient = model.peak ? palette.peakFill : palette.offFill
  const fontSize = dense ? 10 : 11
  const ring =
    model.hasState &&
    settings.showCountdown &&
    settings.showRing &&
    model.progress !== undefined &&
    model.countdown !== undefined
  const dotSize = dense ? 5 : 6
  const ringSize = dense ? 12 : 14

  const ringNode = (
    <progressCircle
      key={`${keyPrefix}-ring`}
      percentage={Math.max(0, Math.min(100, model.progress ?? 0))}
      appearance="compact"
      size={ringSize}
      track={model.peak ? palette.peakTrack : palette.offTrack}
      progress={color}
    />
  )
  const dotNode = (
    <box
      key={`${keyPrefix}-dot`}
      w={dotSize}
      h={dotSize}
      radius={dotSize / 2}
      fill={color}
      loop={model.peak && settings.pulse && motion ? "blink:2:0.55" : undefined}
    />
  )
  const indicatorNode = ring ? ringNode : dotNode

  const labelNode = model.label ? (
    <text
      key={`${keyPrefix}-label`}
      size={fontSize}
      weight="semibold"
      tracking={0.02}
      noWrap
      color={color}
    >
      {model.label}
    </text>
  ) : null

  const metricNode =
    model.hasState && settings.showCountdown && model.countdown !== undefined ? (
      <metric
        key={`${keyPrefix}-metric`}
        value={model.countdownValue ?? 0}
        text={model.countdown}
        tabular
        animate={motion}
        size={fontSize}
        weight="semibold"
        color={color}
      />
    ) : null

  const modelNode =
    settings.showModel && model.modelKey ? (
      <text
        key={`${keyPrefix}-model`}
        size={dense ? 9 : 10}
        weight="medium"
        noWrap
        color={color}
      >
        {model.modelKey}
      </text>
    ) : null

  const transition = animateState
    ? ({ enter: "fade scale spring:0.35", exit: "fade scale", layout: true } as const)
    : {}

  function shell(content: UiNode): UiNode {
    const wrapperKey = `${keyPrefix}-${model.peak ? "peak" : "off"}-${style}-${compact ? "compact" : "full"}`
    if (style === "pill") {
      const px = compact ? 6 : dense ? 7 : 8
      const gap = compact ? 0 : dense ? 4 : 5
      return (
        <row
          key={wrapperKey}
          align="center"
          gap={gap}
          h={dense ? 20 : 22}
          px={px}
          label={options.label}
          radius={999}
          gradient={gradient}
          angle={180}
          border={border}
          borderWidth={1}
          {...transition}
        >
          {content}
        </row>
      )
    }
    const px = style === "compact" && !compact ? 4 : 0
    return (
      <row
        key={wrapperKey}
        align="center"
        gap={compact ? 0 : 4}
        h={dense ? 20 : 22}
        px={px}
        label={options.label}
        {...transition}
      >
        {content}
      </row>
    )
  }

  if (compact) {
    if (model.hasState && style !== "text") return shell(indicatorNode)
    return shell(
      <text
        key={`${keyPrefix}-compact-label`}
        size={11}
        weight="semibold"
        tracking={0.02}
        noWrap
        color={color}
      >
        {model.label || model.modelKey || model.text}
      </text>,
    )
  }

  const content = (
    <>
      {model.hasState && style !== "text" ? indicatorNode : null}
      {labelNode}
      {metricNode}
      {modelNode}
    </>
  )
  return shell(content)
}

export type TimelineBarProps = {
  readonly width: number
  readonly height: number
  readonly windows: readonly TimelineWindow[]
  readonly nowMinute: number
  readonly palette: BadgePalette
  readonly keyPrefix: string
}

export function renderTimelineBar(input: TimelineBarProps): UiNode {
  const radius = Math.max(1, input.height / 2)
  const markerWidth = input.height >= 8 ? 2 : 1.5
  const markerLeft = Math.max(
    0,
    Math.min(input.width - markerWidth, timelinePoint(input.nowMinute, input.width) - markerWidth / 2),
  )
  return (
    <box
      key={`${input.keyPrefix}-track`}
      w={input.width}
      h={input.height}
      radius={radius}
      fill={input.palette.track}
      clip={radius}
    >
      {input.windows.map((window, index) => {
        const left = timelinePoint(window.start, input.width)
        const width = Math.max(1, timelinePoint(window.end - window.start, input.width))
        return (
          <box
            key={`${input.keyPrefix}-window-${index}`}
            pin={{ left, top: 0 }}
            w={width}
            h={input.height}
            fill={input.palette.peak}
          />
        )
      })}
      <box
        key={`${input.keyPrefix}-now`}
        pin={{ left: markerLeft, top: 0 }}
        w={markerWidth}
        h={input.height}
        fill={input.palette.now}
      />
    </box>
  )
}

const TIMELINE_WIDTH = 300
const TIMELINE_TICKS = ["00:00", "06:00", "12:00", "18:00", "24:00 UTC"] as const

export function renderBadgeTooltip(
  presentation: BadgePresentation,
  palette: BadgePalette,
): UiNode {
  const peak = presentation.peak
  const color = peak ? palette.peak : palette.off

  if (!presentation.hasState) {
    return (
      <col w={TIMELINE_WIDTH} gap={8}>
        <row gap={8} align="center">
          <box
            w={22}
            h={22}
            radius={7}
            justify="center"
            align="center"
            fill={palette.offFill[0]}
            border={palette.offBorder}
            borderWidth={1}
          >
            <icon size={13} color={palette.off}>
              circle-check
            </icon>
          </box>
          <col grow={1} gap={0}>
            <text size={12} weight="semibold" color={palette.textStrong} noWrap truncate>
              No peak schedule
            </text>
            <text size={11} color={palette.textWeaker} noWrap truncate>
              {presentation.modelTitle ?? presentation.modelKey ?? presentation.label}
            </text>
          </col>
        </row>
      </col>
    )
  }

  const nextLabel = presentation.nextStateLabel
    ? `${presentation.nextStateLabel} starts`
    : "Next change"
  const nextValue =
    presentation.nextLocalClock && presentation.nextUtcClock
      ? `${presentation.nextLocalClock} local · ${presentation.nextUtcClock} UTC`
      : presentation.nextUtcClock
        ? `${presentation.nextUtcClock} UTC`
        : "None"
  const remainingValue = presentation.remaining ?? "—"

  const footerParts: string[] = []
  if (presentation.schedule.windowCount > 0) {
    footerParts.push(presentation.schedule.weekdaysOnly ? "Weekdays only" : "All days")
    footerParts.push(
      `${presentation.schedule.windowCount} ${presentation.schedule.windowCount === 1 ? "window" : "windows"}`,
    )
  } else {
    footerParts.push("No peak windows")
  }

  return (
    <col w={TIMELINE_WIDTH} gap={8}>
      <row gap={8} align="center">
        <box
          w={22}
          h={22}
          radius={7}
          justify="center"
          align="center"
          gradient={peak ? palette.peakFill : palette.offFill}
          angle={180}
          border={peak ? palette.peakBorder : palette.offBorder}
          borderWidth={1}
        >
          <icon size={13} color={color}>
            {peak ? "warning" : "circle-check"}
          </icon>
        </box>
        <col grow={1} gap={0} minW={0}>
          <text size={12} weight="semibold" color={palette.textStrong} noWrap truncate>
            {peak ? "Peak hours" : "Off-peak"}
          </text>
          <text size={11} color={palette.textWeaker} noWrap truncate>
            {presentation.modelTitle ?? presentation.modelKey ?? presentation.label}
          </text>
        </col>
        <box
          px={5}
          py={2}
          radius={5}
          fill={peak ? palette.peakFill[0] : palette.offFill[0]}
          border={peak ? palette.peakBorder : palette.offBorder}
          borderWidth={1}
        >
          <text size={9} weight="bold" tracking={0.05} noWrap color={color}>
            {peak ? "PEAK" : "OFF-PEAK"}
          </text>
        </box>
      </row>

      <col w={TIMELINE_WIDTH} gap={4}>
        {renderTimelineBar({
          width: TIMELINE_WIDTH,
          height: 8,
          windows: presentation.schedule.windows,
          nowMinute: utcMinuteOfDay(presentation.nowMs),
          palette,
          keyPrefix: "peak-badge-tooltip",
        })}
        <row w={TIMELINE_WIDTH} justify="between">
          {TIMELINE_TICKS.map((tick) => (
            <text key={tick} size={9} color={palette.textWeaker}>
              {tick}
            </text>
          ))}
        </row>
      </col>

      <box w={TIMELINE_WIDTH} h={1} fill={palette.divider} />

      <col w={TIMELINE_WIDTH} gap={4}>
        <row w={TIMELINE_WIDTH} justify="between" align="center">
          <text size={11} color={palette.textWeak}>
            {nextLabel}
          </text>
          <text size={11} weight="medium" color={palette.textStrong} noWrap>
            {nextValue}
          </text>
        </row>
        <row w={TIMELINE_WIDTH} justify="between" align="center">
          <text size={11} color={palette.textWeak}>
            Remaining
          </text>
          <text size={11} weight="medium" color={peak ? palette.peak : palette.textStrong} noWrap>
            {remainingValue}
          </text>
        </row>
      </col>

      <text size={10} color={palette.textWeaker} noWrap>
        {footerParts.join(" · ")}
      </text>
    </col>
  )
}
