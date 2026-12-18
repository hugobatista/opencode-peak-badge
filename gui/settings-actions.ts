import type { DebugInfo } from "./lib/format"

export type SettingsActionDeps = {
  readonly getDebugInfo: () => DebugInfo | undefined
  readonly clearDebug: () => Promise<void>
  readonly reset: () => Promise<void>
  readonly refresh: (force?: boolean) => Promise<void>
  readonly Toast: ToastService
  readonly Dialog: DialogService
  readonly System: SystemService
}

export type SettingsActions = {
  copyDebugPath(): void
  revealDebugPath(): void
  clearDebug(): Promise<void>
  resetWithConfirm(): Promise<void>
  retry(): Promise<void>
}

function copyDebugPath(deps: SettingsActionDeps): void {
  const info = deps.getDebugInfo()
  if (info === undefined) return
  try {
    deps.System.CopyText(info.path)
    deps.Toast.Show({ title: "Peak Badge", description: "Debug log path copied to the clipboard." })
  } catch {
    deps.Toast.Show({
      title: "Peak Badge",
      description: "Could not copy the debug log path.",
      variant: "error",
    })
  }
}

function revealDebugPath(deps: SettingsActionDeps): void {
  const info = deps.getDebugInfo()
  if (info === undefined) return
  try {
    deps.System.Reveal(info.path)
  } catch {
    copyDebugPath(deps)
  }
}

async function clearDebug(deps: SettingsActionDeps): Promise<void> {
  try {
    await deps.clearDebug()
    deps.Toast.Show({ title: "Peak Badge", description: "Debug log cleared." })
  } catch {
    deps.Toast.Show({
      title: "Peak Badge",
      description: "Could not clear the debug log.",
      variant: "error",
    })
  }
}

async function resetWithConfirm(deps: SettingsActionDeps): Promise<void> {
  const confirmed = await deps.Dialog.ConfirmAsync({
    title: "Reset settings?",
    body: "Restore the built-in settings. No data is stored for this plugin.",
    confirmLabel: "Reset",
    destructive: true,
  })
  if (confirmed) await deps.reset()
}

async function retry(deps: SettingsActionDeps): Promise<void> {
  await deps.refresh(true)
}

export function createSettingsActions(deps: SettingsActionDeps): SettingsActions {
  return {
    copyDebugPath: () => copyDebugPath(deps),
    revealDebugPath: () => revealDebugPath(deps),
    clearDebug: () => clearDebug(deps),
    resetWithConfirm: () => resetWithConfirm(deps),
    retry: () => retry(deps),
  }
}
