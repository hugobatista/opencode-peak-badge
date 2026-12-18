import {
  homeBadgeView,
  presentBadge,
  sessionBadgeView,
  type BadgePresentation,
  type BadgeServices,
} from "./badge"
import {
  createBadgePalette,
  renderBadgeChip,
  renderBadgeTooltip,
  renderTimelineBar,
  type BadgePalette,
} from "./badge-view"
import { utcMinuteOfDay } from "./lib/badge-display"
import type { PeakBadgeSettings } from "./lib/settings"

export type BadgeSlotDeps = BadgeServices & {
  readonly Theme: ThemeService
  readonly System: SystemService
  readonly getSettings: () => PeakBadgeSettings
  readonly getTick: () => number
}

export type BadgeSlots = {
  renderHeader(view: View, props: SlotProps): UiNode | null
  renderHome(view: View, props: SlotProps): UiNode | null
}

// Keep the tooltip outside `view.Memo` and not as the slot's root node:
// `ui.tooltip` redeposits its content only when the tooltip node runs again on
// hover, and the slot renderer keys the returned root (which would replace the
// host anchor key). The outer row preserves the tooltip's anchor wrapper key.
function headerShell(
  presented: BadgePresentation,
  settings: PeakBadgeSettings,
  palette: BadgePalette,
  view: View,
  compact: boolean,
): UiNode {
  return (
    <row align="center">
      <tooltip side="bottom">
        {renderBadgeChip(presented, {
          settings,
          palette,
          reducedMotion: view.reducedMotion,
          compact,
          animateState: true,
          keyPrefix: "peak-badge-header",
          label: compact ? presented.text : undefined,
        })}
        {renderBadgeTooltip(presented, palette)}
      </tooltip>
    </row>
  )
}

function headerSlot(view: View, props: SlotProps, deps: BadgeSlotDeps): UiNode | null {
  if (!props.sessionId) return null
  const settings = deps.getSettings()
  const tick = deps.getTick()
  const now = new Date(tick)
  const badge = sessionBadgeView(deps, props.sessionId, props.active, settings, now)
  const presented = presentBadge(badge, settings, now, deps.System.UtcOffset)
  if (!presented) return null
  const compact = props.compact === true
  const palette = createBadgePalette(deps.Theme)
  return headerShell(presented, settings, palette, view, compact)
}

function homeShell(
  presented: BadgePresentation,
  settings: PeakBadgeSettings,
  palette: BadgePalette,
  view: View,
  width: number | undefined,
): UiNode {
  const showDetail = width === undefined || width >= 420
  const showTimeline = (width === undefined || width >= 560) &&
    presented.hasState &&
    presented.schedule.windowCount > 0
  const showUtc = width === undefined || width >= 680
  return (
    <row w="full" align="center">
      <tooltip side="bottom" w="full" grow={1}>
        <row w="full" align="center" gap={8} px={10}>
          {renderBadgeChip(presented, {
            settings,
            palette,
            reducedMotion: view.reducedMotion,
            dense: true,
            animateState: true,
            keyPrefix: "peak-badge-home",
          })}
          {showDetail ? (
            <text size={11} color={palette.textWeak} noWrap truncate grow={1}>
              {presented.summary}
            </text>
          ) : (
            <box grow={1} />
          )}
          {showTimeline ? (
            renderTimelineBar({
              width: 108,
              height: 4,
              windows: presented.schedule.windows,
              nowMinute: utcMinuteOfDay(presented.nowMs),
              palette,
              keyPrefix: "peak-badge-home",
            })
          ) : null}
          {showUtc ? (
            <text size={10} color={palette.textWeaker} noWrap>
              {`UTC ${presented.utcNow}`}
            </text>
          ) : null}
        </row>
        {renderBadgeTooltip(presented, palette)}
      </tooltip>
    </row>
  )
}

function homeSlot(view: View, props: SlotProps, deps: BadgeSlotDeps): UiNode | null {
  if (deps.Sessions.Routed()) return null
  const settings = deps.getSettings()
  const tick = deps.getTick()
  const now = new Date(tick)
  const badge = homeBadgeView(deps, settings, now)
  const presented = presentBadge(badge, settings, now, deps.System.UtcOffset)
  if (!presented) return null
  const width = typeof props.width === "number" ? props.width : undefined
  const palette = createBadgePalette(deps.Theme)
  return homeShell(presented, settings, palette, view, width)
}

export function createBadgeSlots(deps: BadgeSlotDeps): BadgeSlots {
  return {
    renderHeader: (view, props) => headerSlot(view, props, deps),
    renderHome: (view, props) => homeSlot(view, props, deps),
  }
}
