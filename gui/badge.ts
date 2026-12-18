// Badge view resolution and presentation shared by the Desktop slots.

import {
  badgeForModels,
  badgeLabel,
  runningSubagentRefs,
  type BadgeState,
  type ModelRef,
} from "./lib/core"
import {
  badgeColor,
  formatBadgeTooltip,
  type BadgeColor,
  type UtcOffsetLookup,
} from "./lib/badge-display"
import { resolveSettings, type PeakBadgeSettings } from "./lib/settings"

export type BadgeView = { state: BadgeState | undefined; model: ModelRef | undefined }

export type BadgeServices = {
  readonly Sessions: SessionsService
  readonly Composer: ComposerService
}

export type BadgePresentation = {
  readonly text: string
  readonly tooltip: string
  readonly peak: boolean
  readonly color: BadgeColor
}

type ThemeSnapshot = Pick<ThemeInfo, "id" | "scheme">

export type BadgeMemoInput = {
  readonly key: string
  readonly changedVersion: number
  readonly tick: number
  readonly presentation: BadgePresentation
  readonly theme: ThemeSnapshot
  readonly settings: PeakBadgeSettings
  readonly extras?: readonly (string | number | undefined)[]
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
  const state = badgeForModels({
    now,
    rules: current.rules,
    labels: current.labels,
    main,
    subagents,
    alwaysShow: current.alwaysShow,
  })
  return { state, model: main }
}

export function homeBadgeView(
  services: BadgeServices,
  settings: PeakBadgeSettings,
  now: Date,
): BadgeView {
  const current = resolveSettings(settings)
  const main = toRefFromComposer(services.Composer.Model())
  const state = badgeForModels({
    now,
    rules: current.rules,
    labels: current.labels,
    main,
    subagents: [],
    alwaysShow: current.alwaysShow,
  })
  return { state, model: main }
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
  const state = view.state
  return {
    text,
    tooltip: formatBadgeTooltip(state, now.getTime(), utcOffset) ?? text,
    peak: state?.peak === true,
    color: badgeColor(state),
  }
}

export function badgeMemoVersion(input: BadgeMemoInput): string {
  return [
    input.key,
    input.changedVersion,
    input.tick,
    input.presentation.text,
    input.presentation.tooltip,
    input.presentation.color,
    input.theme.id,
    input.theme.scheme,
    JSON.stringify(input.settings),
    ...(input.extras ?? []),
  ].join("|")
}
