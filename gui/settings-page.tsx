import { createBadgePalette, type BadgePalette } from "./badge-view"
import { currentNow } from "./lib/core"
import type { DebugInfo } from "./lib/format"
import type { PeakBadgeSettings } from "./lib/settings"
import { createSettingsActions, type SettingsActions } from "./settings-actions"
import { createSettingsEditors, type SettingsEditors } from "./settings-editors"
import { renderSettingsPage, type SettingsPageModel } from "./settings-sections"

export type SettingsPageDeps = {
  readonly changed: { Version(): number }
  readonly getSettings: () => PeakBadgeSettings
  readonly getError: () => string | undefined
  readonly getVersion: () => string | undefined
  readonly getDebugInfo: () => DebugInfo | undefined
  readonly save: (next: PeakBadgeSettings) => void
  readonly reset: () => Promise<void>
  readonly refresh: (force?: boolean) => Promise<void>
  readonly clearDebug: () => Promise<void>
  readonly Toast: ToastService
  readonly Dialog: DialogService
  readonly System: SystemService
  readonly Theme: ThemeService
}

export type SettingsPageController = {
  render(view: View): UiNode | null
  syncEditors(settings: PeakBadgeSettings): void
  dispose(): void
}

type SettingsViewInfo = {
  readonly palette: BadgePalette
  readonly nowMs: number
  readonly themeId: string
  readonly reducedMotion: boolean
}

function buildModel(
  deps: SettingsPageDeps,
  editors: SettingsEditors,
  actions: SettingsActions,
  view: View,
): SettingsPageModel & SettingsViewInfo {
  const settings = deps.getSettings()
  const now = currentNow(settings.fakeTime, new Date(deps.System.Now()))
  return {
    settings,
    error: deps.getError(),
    version: deps.getVersion(),
    debugInfo: deps.getDebugInfo(),
    editors,
    actions,
    save: deps.save,
    palette: createBadgePalette(deps.Theme),
    nowMs: now.getTime(),
    themeId: deps.Theme.Current().id,
    reducedMotion: view.reducedMotion,
  }
}

function settingsVersion(
  model: SettingsPageModel & SettingsViewInfo,
  changedVersion: number,
  view: View,
): string {
  return [
    "peak-badge-settings",
    changedVersion,
    view.dark ? "dark" : "light",
    model.themeId,
    model.reducedMotion ? "rm" : "motion",
    model.nowMs,
    JSON.stringify(model.settings),
    model.error ?? "",
    model.version ?? "",
    model.debugInfo?.path ?? "",
    model.debugInfo?.bytes ?? 0,
    model.editors.version(),
  ].join("|")
}

export function createSettingsPageController(
  ctx: WindowContext,
  deps: SettingsPageDeps,
): SettingsPageController {
  const editors = createSettingsEditors(ctx, deps.getSettings, deps.save)
  const actions = createSettingsActions({
    getDebugInfo: deps.getDebugInfo,
    clearDebug: deps.clearDebug,
    reset: deps.reset,
    refresh: deps.refresh,
    Toast: deps.Toast,
    Dialog: deps.Dialog,
    System: deps.System,
  })
  const readModel = (view: View) => buildModel(deps, editors, actions, view)

  return {
    render(view: View): UiNode | null {
      const model = readModel(view)
      const version = settingsVersion(model, deps.changed.Version(), view)
      return view.Memo("peak-badge-settings", version, () => renderSettingsPage(model))
    },
    syncEditors(next: PeakBadgeSettings): void {
      editors.sync(next)
    },
    dispose(): void {
      editors.dispose()
    },
  }
}
