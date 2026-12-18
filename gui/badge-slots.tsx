import {
  badgeMemoVersion,
  homeBadgeView,
  presentBadge,
  sessionBadgeView,
  type BadgePresentation,
  type BadgeServices,
} from "./badge"
import type { PeakBadgeSettings } from "./lib/settings"

export type BadgeSlotDeps = BadgeServices & {
  readonly changed: { Version(): number }
  readonly Theme: ThemeService
  readonly System: SystemService
  readonly getSettings: () => PeakBadgeSettings
  readonly getTick: () => number
}

export type BadgeSlots = {
  renderHeader(view: View, props: SlotProps): UiNode | null
  renderHome(view: View, props: SlotProps): UiNode | null
}

function headerMemoVersion(
  deps: BadgeSlotDeps,
  props: SlotProps,
  presented: BadgePresentation,
  compact: boolean,
  tick: number,
): string {
  return badgeMemoVersion({
    key: "peak-badge-header",
    changedVersion: deps.changed.Version(),
    tick,
    presentation: presented,
    theme: deps.Theme.Current(),
    settings: deps.getSettings(),
    extras: [
      props.sessionId,
      props.active === false ? "0" : props.active ? "1" : "",
      compact ? "1" : "0",
    ],
  })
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
  const version = headerMemoVersion(deps, props, presented, compact, tick)
  return view.Memo("peak-badge-header", version, () => (
    <tooltip side="bottom">
      <row gap={4} align="center" label={compact ? presented.text : undefined}>
        {badge.state ? (
          <icon size={12} color={presented.color}>
            {presented.peak ? "warning" : "circle-check"}
          </icon>
        ) : null}
        {compact ? null : (
          <text size={11} weight="semibold" tracking={0.02} noWrap color={presented.color}>
            {presented.text}
          </text>
        )}
      </row>
      <text size={12}>{presented.tooltip}</text>
    </tooltip>
  ))
}

function homeSlot(view: View, props: SlotProps, deps: BadgeSlotDeps): UiNode | null {
  if (deps.Sessions.Routed()) return null
  const settings = deps.getSettings()
  const tick = deps.getTick()
  const now = new Date(tick)
  const badge = homeBadgeView(deps, settings, now)
  const presented = presentBadge(badge, settings, now, deps.System.UtcOffset)
  if (!presented) return null
  const version = badgeMemoVersion({
    key: "peak-badge-home",
    changedVersion: deps.changed.Version(),
    tick,
    presentation: presented,
    theme: deps.Theme.Current(),
    settings,
    extras: [props.width ?? ""],
  })
  return view.Memo("peak-badge-home", version, () => (
    <tooltip side="bottom">
      <text size={11} weight="semibold" tracking={0.02} noWrap color={presented.color}>
        {presented.text}
      </text>
      <text size={12}>{presented.tooltip}</text>
    </tooltip>
  ))
}

export function createBadgeSlots(deps: BadgeSlotDeps): BadgeSlots {
  return {
    renderHeader: (view, props) => headerSlot(view, props, deps),
    renderHome: (view, props) => homeSlot(view, props, deps),
  }
}
