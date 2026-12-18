import type { Context } from "@opencode/plugin/tui/context"
import type { WindowSpec } from "../gui/lib/core"
import { formatBytes, type DebugInfo } from "../gui/lib/format"
import { PLUGIN_VERSION } from "../version"
import {
  BADGE_STYLES,
  formatBadgeStyle,
  formatModels,
  formatWindows,
  isBadgeStyle,
  isWindowValid,
  isValidFakeTime,
  isValidModelLine,
  isValidPollSeconds,
  onOff,
  type BadgeStyle,
  type PeakBadgeSettings,
} from "../gui/lib/settings"

/** The state the settings dialog reads and writes. */
export type SettingsDialogState = {
  readonly settings: () => PeakBadgeSettings
  save(next: PeakBadgeSettings): Promise<void>
  reset(): Promise<void>
  readonly debugInfo: () => DebugInfo | undefined
  clearDebug(): Promise<void>
}

type MainChoice =
  | "enabled"
  | "windows"
  | "models"
  | "weekdaysOnly"
  | "subagents"
  | "alwaysShow"
  | "style"
  | "labelPeak"
  | "labelOffPeak"
  | "showModel"
  | "showCountdown"
  | "showRing"
  | "pulse"
  | "debug"
  | "debugInfo"
  | "debugClear"
  | "pollSeconds"
  | "fakeTime"
  | "reset"
  | "done"

type WindowChoice = number | "add" | "remove"
type ModelChoice = number | "add" | "remove"

const MODEL_HELP =
  "Exact provider/model, re:<pattern>, or a JSON object with id or pattern and optional windows/weekdaysOnly."

/**
 * The TUI's settings editor. The TUI SDK has no settings-page registry, so the
 * editor is a command (`/peak-badge` or the command palette) that opens the
 * host's native select/prompt/confirm dialogs. Every change is stored through
 * the shared RPC, so the desktop page and the TUI badge follow it immediately.
 */
export async function openPeakBadgeSettings(ctx: Context, state: SettingsDialogState): Promise<void> {
  for (;;) {
    const current = state.settings()
    if (!current.enabled) {
      const choice = await ctx.ui.dialog.select<"enabled" | "done">({
        title: "Peak Badge settings",
        options: [
          { title: "Enabled", value: "enabled", description: "off", category: "General" },
          {
            title: "Version",
            value: "done",
            description: `v${PLUGIN_VERSION}`,
            category: "About",
            disabled: true,
          },
          { title: "Done", value: "done", category: "Actions" },
        ],
      })
      if (choice === "enabled") await state.save({ ...current, enabled: true })
      return
    }
    const choice = await ctx.ui.dialog.select<MainChoice>({
      title: "Peak Badge settings",
      placeholder: "Filter settings",
      options: [
        {
          title: "Enabled",
          value: "enabled",
          description: onOff(current.enabled),
          category: "General",
        },
        {
          title: "Peak windows",
          value: "windows",
          description: formatWindows(current.windows),
          category: "Peak hours",
        },
        {
          title: "Weekdays only",
          value: "weekdaysOnly",
          description: onOff(current.weekdaysOnly),
          category: "Peak hours",
        },
        {
          title: "Models",
          value: "models",
          description: formatModels(current.models),
          category: "Models",
        },
        {
          title: "Include subagents",
          value: "subagents",
          description: onOff(current.subagents),
          category: "Models",
        },
        {
          title: "Show unmatched models",
          value: "alwaysShow",
          description: onOff(current.alwaysShow),
          category: "Models",
        },
        {
          title: "Badge style (Desktop)",
          value: "style",
          description: formatBadgeStyle(current.style),
          category: "Badge",
        },
        {
          title: "Peak label",
          value: "labelPeak",
          description: current.labelPeak,
          category: "Badge",
        },
        {
          title: "Off-peak label",
          value: "labelOffPeak",
          description: current.labelOffPeak,
          category: "Badge",
        },
        {
          title: "Show model in badge",
          value: "showModel",
          description: onOff(current.showModel),
          category: "Badge",
        },
        {
          title: "Show countdown in badge",
          value: "showCountdown",
          description: onOff(current.showCountdown),
          category: "Badge",
        },
        {
          title: "Progress ring (Desktop)",
          value: "showRing",
          description: onOff(current.showRing),
          category: "Badge",
        },
        {
          title: "Pulse when peak (Desktop)",
          value: "pulse",
          description: onOff(current.pulse),
          category: "Badge",
        },
        {
          title: "Poll seconds",
          value: "pollSeconds",
          description: current.pollSeconds,
          category: "Refresh",
        },
        {
          title: "Fake time",
          value: "fakeTime",
          description: current.fakeTime || "real clock",
          category: "Advanced",
        },
        {
          title: "Debug logging",
          value: "debug",
          description: onOff(current.debug),
          category: "Debug",
        },
        {
          title: "Log file",
          value: "debugInfo",
          description: state.debugInfo() === undefined
            ? "loading…"
            : `${state.debugInfo()!.path} · ${formatBytes(state.debugInfo()!.bytes)}`,
          category: "Debug",
          disabled: true,
        },
        {
          title: "Clear debug log",
          value: "debugClear",
          description: "Remove the debug log and its rotated backup",
          category: "Debug",
        },
        {
          title: "Reset settings",
          value: "reset",
          description: "Restore the built-in settings",
          category: "Reset",
        },
        {
          title: "Version",
          value: "done",
          description: `v${PLUGIN_VERSION}`,
          category: "About",
          disabled: true,
        },
        { title: "Done", value: "done", category: "Actions" },
      ],
    })
    if (choice === undefined || choice === "done") return

    switch (choice) {
      case "windows":
        await editWindows(ctx, state)
        break
      case "models":
        await editModels(ctx, state)
        break
      case "style":
        await editStyle(ctx, state)
        break
      case "enabled":
      case "weekdaysOnly":
      case "subagents":
      case "alwaysShow":
      case "showModel":
      case "showCountdown":
      case "showRing":
      case "pulse":
      case "debug":
        await toggle(state, choice)
        break
      case "debugInfo":
        const info = state.debugInfo()
        await ctx.ui.dialog.alert({
          title: "Debug log",
          message: info === undefined ? "The log is not available yet." : `${info.path} · ${formatBytes(info.bytes)}`,
        })
        break
      case "debugClear":
        await state.clearDebug()
        ctx.ui.toast.show({ message: "Debug log cleared", variant: "success" })
        break
      case "labelPeak":
      case "labelOffPeak":
        await editText(ctx, state, choice)
        break
      case "pollSeconds":
        await editText(ctx, state, choice, isValidPollSeconds, "Use a number of seconds greater than or equal to 1.")
        break
      case "fakeTime":
        await editText(
          ctx,
          state,
          choice,
          isValidFakeTime,
          "Use an ISO timestamp, or leave it empty to use the real clock.",
        )
        break
      case "reset":
        await reset(ctx, state)
        break
    }
  }
}

type BooleanKey =
  | "enabled"
  | "weekdaysOnly"
  | "subagents"
  | "alwaysShow"
  | "showModel"
  | "showCountdown"
  | "showRing"
  | "pulse"
  | "debug"
type TextKey = "labelPeak" | "labelOffPeak" | "pollSeconds" | "fakeTime"

async function toggle(state: SettingsDialogState, key: BooleanKey): Promise<void> {
  const current = state.settings()
  const next = { ...current }
  next[key] = !current[key]
  await state.save(next)
}

async function editStyle(ctx: Context, state: SettingsDialogState): Promise<void> {
  const choice = await ctx.ui.dialog.select<BadgeStyle>({
    title: "Badge style (Desktop)",
    options: BADGE_STYLES.map((style) => ({
      title: formatBadgeStyle(style),
      value: style,
      description:
        style === "pill"
          ? "Tinted capsule in peak"
          : style === "compact"
            ? "Indicator and text, no capsule"
            : "Text only, no leading indicator",
    })),
  })
  if (choice === undefined || !isBadgeStyle(choice)) return
  await state.save({ ...state.settings(), style: choice })
}

async function editText(
  ctx: Context,
  state: SettingsDialogState,
  key: TextKey,
  validate?: (value: string) => boolean,
  invalid?: string,
): Promise<void> {
  const current = state.settings()
  const value = await ctx.ui.dialog.prompt({
    title: key === "labelPeak" ? "Peak label" : key === "labelOffPeak" ? "Off-peak label" : key === "pollSeconds" ? "Poll seconds" : "Fake time",
    description:
      key === "labelPeak" || key === "labelOffPeak"
        ? "Text shown on the badge."
        : key === "pollSeconds"
          ? "Seconds between recomputations."
          : "Refresh the badge with a fixed time for testing.",
    value: current[key],
  })
  if (value === undefined) return
  if (validate && !validate(value)) {
    await ctx.ui.dialog.alert({
      title: "Invalid value",
      message: invalid ?? "That value is not valid. No change was saved.",
    })
    return
  }
  const next = { ...state.settings() }
  next[key] = value
  await state.save(next)
}

async function editWindows(ctx: Context, state: SettingsDialogState): Promise<void> {
  for (;;) {
    const current = state.settings()
    const choice = await ctx.ui.dialog.select<WindowChoice>({
      title: "Peak windows (UTC)",
      placeholder: "Filter windows",
      options: [
        ...current.windows.map((window, index) => ({
          title: `${window[0]} - ${window[1]}`,
          value: index,
          description: isWindowValid(window) ? undefined : "invalid; ignored",
          category: "Current",
        })),
        { title: "Add window", value: "add", category: "Actions" },
        ...(current.windows.length > 0
          ? [{ title: "Remove window", value: "remove" as const, category: "Actions" }]
          : []),
      ],
    })
    if (choice === undefined) return
    if (choice === "add") {
      await addWindow(ctx, state)
      continue
    }
    if (choice === "remove") {
      await removeWindow(ctx, state)
      continue
    }
    await editWindow(ctx, state, choice)
  }
}

async function editWindow(ctx: Context, state: SettingsDialogState, index: number): Promise<void> {
  const current = state.settings()
  const window = current.windows[index]
  if (!window) return

  const start = await ctx.ui.dialog.prompt({
    title: "Window start",
    description: "UTC time in HH:MM.",
    value: window[0],
  })
  if (start === undefined) return
  const end = await ctx.ui.dialog.prompt({
    title: "Window end",
    description: "UTC time in HH:MM. An end at or before the start wraps midnight.",
    value: window[1],
  })
  if (end === undefined) return

  const next: WindowSpec = [start, end]
  if (!isWindowValid(next)) {
    await ctx.ui.dialog.alert({
      title: "Invalid window",
      message: "Use HH:MM for both the start and the end. No change was saved.",
    })
    return
  }

  const settings = state.settings()
  await state.save({
    ...settings,
    windows: settings.windows.map((item, itemIndex) => (itemIndex === index ? next : item)),
  })
}

async function addWindow(ctx: Context, state: SettingsDialogState): Promise<void> {
  const start = await ctx.ui.dialog.prompt({
    title: "Window start",
    description: "UTC time in HH:MM.",
    placeholder: "01:00",
  })
  if (start === undefined) return
  const end = await ctx.ui.dialog.prompt({
    title: "Window end",
    description: "UTC time in HH:MM. An end at or before the start wraps midnight.",
    placeholder: "04:00",
  })
  if (end === undefined) return

  const window: WindowSpec = [start, end]
  if (!isWindowValid(window)) {
    await ctx.ui.dialog.alert({
      title: "Invalid window",
      message: "Use HH:MM for both the start and the end. No change was saved.",
    })
    return
  }

  const settings = state.settings()
  await state.save({ ...settings, windows: [...settings.windows, window] })
}

async function removeWindow(ctx: Context, state: SettingsDialogState): Promise<void> {
  const current = state.settings()
  const index = await ctx.ui.dialog.select<number>({
    title: "Remove window",
    options: current.windows.map((window, itemIndex) => ({
      title: `${window[0]} - ${window[1]}`,
      value: itemIndex,
      category: "Current",
    })),
  })
  if (index === undefined) return
  await state.save({
    ...current,
    windows: current.windows.filter((_, itemIndex) => itemIndex !== index),
  })
}

async function editModels(ctx: Context, state: SettingsDialogState): Promise<void> {
  for (;;) {
    const current = state.settings()
    const choice = await ctx.ui.dialog.select<ModelChoice>({
      title: "Models",
      placeholder: "Filter models",
      options: [
        ...current.models.map((model, index) => ({
          title: model || "(empty)",
          value: index,
          description: isValidModelLine(model) ? undefined : "invalid; ignored",
          category: "Current",
        })),
        { title: "Add model", value: "add", category: "Actions" },
        ...(current.models.length > 0
          ? [{ title: "Remove model", value: "remove" as const, category: "Actions" }]
          : []),
      ],
    })
    if (choice === undefined) return
    if (choice === "add") {
      await addModel(ctx, state)
      continue
    }
    if (choice === "remove") {
      await removeModel(ctx, state)
      continue
    }
    await editModel(ctx, state, choice)
  }
}

async function editModel(ctx: Context, state: SettingsDialogState, index: number): Promise<void> {
  const current = state.settings()
  const model = current.models[index]
  if (model === undefined) return

  const value = await ctx.ui.dialog.prompt({
    title: "Model",
    description: MODEL_HELP,
    value: model,
  })
  if (value === undefined) return
  if (!isValidModelLine(value)) {
    await ctx.ui.dialog.alert({
      title: "Invalid model",
      message: `${MODEL_HELP} No change was saved.`,
    })
    return
  }

  const settings = state.settings()
  await state.save({
    ...settings,
    models: settings.models.map((item, itemIndex) => (itemIndex === index ? value : item)),
  })
}

async function addModel(ctx: Context, state: SettingsDialogState): Promise<void> {
  const value = await ctx.ui.dialog.prompt({
    title: "Model",
    description: MODEL_HELP,
    placeholder: "provider/model",
  })
  if (value === undefined) return
  if (!isValidModelLine(value)) {
    await ctx.ui.dialog.alert({
      title: "Invalid model",
      message: `${MODEL_HELP} No change was saved.`,
    })
    return
  }

  const settings = state.settings()
  await state.save({ ...settings, models: [...settings.models, value] })
}

async function removeModel(ctx: Context, state: SettingsDialogState): Promise<void> {
  const current = state.settings()
  const index = await ctx.ui.dialog.select<number>({
    title: "Remove model",
    options: current.models.map((model, itemIndex) => ({
      title: model || "(empty)",
      value: itemIndex,
      category: "Current",
    })),
  })
  if (index === undefined) return
  await state.save({
    ...current,
    models: current.models.filter((_, itemIndex) => itemIndex !== index),
  })
}

async function reset(ctx: Context, state: SettingsDialogState): Promise<void> {
  const confirmed = await ctx.ui.dialog.confirm({
    title: "Reset settings?",
    message: "Restore the built-in peak windows, models, labels and flags?",
    label: { confirm: "Reset", cancel: "Cancel" },
  })
  if (confirmed) await state.reset()
}
