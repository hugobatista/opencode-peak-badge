export const PLUGIN_TITLE = "Peak Badge"
export const SETTINGS_PAGE_ID = "peak-badge"
export const SETTINGS_PAGE_ICON = "settings"
export const SETTINGS_PAGE_DESCRIPTION =
  "Settings are stored on the server and shared by the TUI and Desktop. Changes apply live."
export const SETTINGS_COMMAND_ID = "settings"
export const SETTINGS_COMMAND_TITLE = "Peak Badge settings"
export const SETTINGS_COMMAND_DESCRIPTION = "Peak windows, models, labels and refresh"

export const SETTINGS_ENTRIES: SettingEntry[] = [
  {
    id: "peak-badge",
    title: "Peak Badge",
    description: "Peak hours, models and badge settings",
    keywords: "peak off-peak deepseek",
  },
  { id: "peak-badge-enabled", title: "Enabled", description: "Show the badge and poll for state" },
  {
    id: "peak-badge-preview",
    title: "Preview",
    description: "Live preview of the badge in both states",
  },
  { id: "peak-badge-windows", title: "Peak windows", description: "UTC windows when the badge is peak" },
  { id: "peak-badge-weekdays", title: "Weekdays only", description: "Weekends are off-peak" },
  { id: "peak-badge-models", title: "Models", description: "Tracked model ids and patterns" },
  {
    id: "peak-badge-subagents",
    title: "Include subagents",
    description: "Running subagents can make the parent peak",
  },
  {
    id: "peak-badge-always-show",
    title: "Show unmatched models",
    description: "Badge the main model without a matching rule",
  },
  {
    id: "peak-badge-style",
    title: "Style",
    description: "Pill, Compact or Text only badge appearance",
  },
  { id: "peak-badge-label-peak", title: "Peak label", description: "Text shown when peak" },
  { id: "peak-badge-label-off", title: "Off-peak label", description: "Text shown when off-peak" },
  {
    id: "peak-badge-show-model",
    title: "Show model in badge",
    description: "Append provider/model to the badge",
  },
  {
    id: "peak-badge-show-countdown",
    title: "Show countdown in badge",
    description: "Append time until the next state change",
  },
  {
    id: "peak-badge-show-ring",
    title: "Progress ring",
    description: "Show elapsed share of the current window as a ring",
  },
  {
    id: "peak-badge-pulse",
    title: "Pulse when peak",
    description: "Pulse the status dot while in peak",
  },
  { id: "peak-badge-poll", title: "Poll seconds", description: "Badge recompute interval" },
  { id: "peak-badge-fake-time", title: "Fake time", description: "Fixed time for testing" },
  {
    id: "peak-badge-debug",
    title: "Debug logging",
    description: "Write [peak-badge] lines to the server log file",
  },
  {
    id: "peak-badge-debug-path",
    title: "Log file",
    description: "Path of the debug log on the server",
  },
  {
    id: "peak-badge-debug-clear",
    title: "Clear debug log",
    description: "Remove the current debug log file",
  },
  { id: "peak-badge-reset", title: "Reset settings", description: "Restore the built-in settings" },
]
