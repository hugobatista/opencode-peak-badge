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
}

export type SettingsPageController = {
  render(view: View): UiNode | null
  syncEditors(settings: PeakBadgeSettings): void
  dispose(): void
}

function buildModel(
  deps: SettingsPageDeps,
  editors: SettingsEditors,
  actions: SettingsActions,
): SettingsPageModel {
  return {
    settings: deps.getSettings(),
    error: deps.getError(),
    version: deps.getVersion(),
    debugInfo: deps.getDebugInfo(),
    editors,
    actions,
    save: deps.save,
  }
}

function settingsVersion(model: SettingsPageModel, changedVersion: number, view: View): string {
  return [
    "peak-badge-settings",
    changedVersion,
    view.dark ? "dark" : "light",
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
  const readModel = () => buildModel(deps, editors, actions)

  return {
    render(view: View): UiNode | null {
      const model = readModel()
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
