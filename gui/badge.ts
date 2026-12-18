// Badge view resolution and presentation shared by the Desktop slots.

import {
  badgeForModelsWithRules,
  badgeLabel,
  formatCountdown,
  runningSubagentRefs,
  type BadgeState,
  type ModelRef,
  type ResolvedModelRule,
} from "./lib/core"
import {
  badgeColor,
  elapsedPercentage,
  formatBadgeTooltip,
  formatLocalClock,
  formatRemainingLong,
  formatTransitionClock,
  remainingMinutes,
  scheduleFromRules,
  type BadgeColor,
  type BadgeSchedule,
  type UtcOffsetLookup,
} from "./lib/badge-display"
import { resolveSettings, type PeakBadgeSettings } from "./lib/settings"

export type BadgeView = {
  state: BadgeState | undefined
  model: ModelRef | undefined
  rules: readonly ResolvedModelRule[]
}

export type BadgeServices = {
  readonly Sessions: SessionsService
  readonly Composer: ComposerService
}

export type BadgePresentation = {
  /** Legacy combined text: label, countdown and (when enabled) model. */
  readonly text: string
  /** Plain one-line tooltip, kept for compact/fallback surfaces and tests. */
  readonly tooltip: string
  readonly peak: boolean
  readonly color: BadgeColor
  /** False when only a model is shown for an unmatched model. */
  readonly hasState: boolean
  readonly label: string
  readonly modelKey?: string
  readonly modelTitle?: string
  readonly countdown?: string
  readonly countdownValue?: number
  /** Elapsed share of the current peak/off-peak segment, 0..100. */
  readonly progress?: number
  readonly remaining?: string
  readonly nextStateLabel?: string
  readonly nextLocalClock?: string
  readonly nextUtcClock?: string
  readonly schedule: BadgeSchedule
  readonly utcNow: string
  readonly nowMs: number
  readonly summary: string
  readonly since?: number
  readonly until?: number
}

function toRefFromComposer(model: ComposerModel | null | undefined): ModelRef | undefined {
  return model?.providerId && model.modelId
    ? { providerID: model.providerId, id: model.modelId }
    : undefined
}

function toRefFromSession(session: Session | null | undefined): ModelRef | undefined {
  return session?.providerId && session.modelId
    ? { providerID: session.providerId, id: session.modelId }
    : undefined
}

function subagentRefs(services: BadgeServices, session: Session | null): ModelRef[] {
  const list = session?.serverId ? services.Sessions.List({ server: session.serverId }) : services.Sessions.List()
  const byId = new Map<string, Session>()
  const children = new Map<string, string[]>()
  for (const item of list) {
    byId.set(item.id, item)
    if (!item.parentId) continue
    const siblings = children.get(item.parentId)
    if (siblings) siblings.push(item.id)
    else children.set(item.parentId, [item.id])
  }
  if (!session) return []
  return runningSubagentRefs({
    sessionID: session.id,
    family: (id) => children.get(id) ?? [],
    status: (id) => (byId.get(id)?.busy ? "running" : "idle"),
    model: (id) => toRefFromSession(byId.get(id)),
  })
}

export function sessionBadgeView(
  services: BadgeServices,
  sessionId: string,
  active: boolean | undefined,
  settings: PeakBadgeSettings,
  now: Date,
): BadgeView {
  const current = resolveSettings(settings)
  const session = services.Sessions.Get(sessionId)
  const main =
    (active === false ? undefined : toRefFromComposer(services.Composer.Model())) ??
    toRefFromSession(session)
  const subagents = current.subagents ? subagentRefs(services, session) : []
  const { state, rules } = badgeForModelsWithRules({
    now,
    rules: current.rules,
    labels: current.labels,
    main,
    subagents,
    alwaysShow: current.alwaysShow,
  })
  return { state, model: main, rules }
}

export function homeBadgeView(
  services: BadgeServices,
  settings: PeakBadgeSettings,
  now: Date,
): BadgeView {
  const current = resolveSettings(settings)
  const main = toRefFromComposer(services.Composer.Model())
  const { state, rules } = badgeForModelsWithRules({
    now,
    rules: current.rules,
    labels: current.labels,
    main,
    subagents: [],
    alwaysShow: current.alwaysShow,
  })
  return { state, model: main, rules }
}

export function badgeText(
  view: BadgeView,
  settings: PeakBadgeSettings,
  now: Date,
): string {
  const current = resolveSettings(settings)
  if (!current.enabled) return ""
  const model = current.showModel && view.model ? `${view.model.providerID}/${view.model.id}` : ""
  return [badgeLabel(view.state, now, current.showCountdown), model].filter(Boolean).join(" ")
}

export function presentBadge(
  view: BadgeView,
  settings: PeakBadgeSettings,
  now: Date,
  utcOffset: UtcOffsetLookup,
): BadgePresentation | null {
  const text = badgeText(view, settings, now)
  if (!text) return null
  const current = resolveSettings(settings)
  const state = view.state
  const nowMs = now.getTime()
  const hasState = state !== undefined
  const peak = state?.peak === true
  const label = state?.label ?? ""
  const modelKey = view.model ? `${view.model.providerID}/${view.model.id}` : undefined
  const modelTitle = view.model ? `${view.model.id} · ${view.model.providerID}` : undefined
  const countdown =
    hasState && current.showCountdown && state?.until !== undefined
      ? formatCountdown(state.until, now)
      : undefined
  const countdownValue = state?.until !== undefined ? remainingMinutes(state.until, nowMs) : undefined
  const progress = elapsedPercentage(state?.since, state?.until, nowMs)
  const remaining = state?.until !== undefined ? formatRemainingLong(state.until, nowMs) : undefined
  const nextStateLabel = state?.until !== undefined ? (state.peak ? "Off-peak" : "Peak") : undefined
  const nextLocalClock =
    state?.until !== undefined ? formatTransitionClock(state.until, nowMs, utcOffset) : undefined
  const nextUtcClock =
    state?.until !== undefined ? formatTransitionClock(state.until, nowMs, () => 0) : undefined
  const schedule = scheduleFromRules(view.rules)
  const utcNow = formatLocalClock(nowMs, 0)
  const summaryParts: string[] = []
  if (modelTitle ?? modelKey) summaryParts.push((modelTitle ?? modelKey)!)
  if (hasState) {
    if (nextStateLabel && nextLocalClock) {
      summaryParts.push(
        `${nextStateLabel} starts at ${nextLocalClock}${remaining ? ` (in ${remaining})` : ""}`,
      )
    } else {
      summaryParts.push(label)
    }
  }
  return {
    text,
    tooltip: formatBadgeTooltip(state, nowMs, utcOffset) ?? text,
    peak,
    color: badgeColor(state),
    hasState,
    label,
    modelKey,
    modelTitle,
    countdown,
    countdownValue,
    progress,
    remaining,
    nextStateLabel,
    nextLocalClock,
    nextUtcClock,
    schedule,
    utcNow,
    nowMs,
    summary: summaryParts.join(" · "),
    since: state?.since,
    until: state?.until,
  }
}
