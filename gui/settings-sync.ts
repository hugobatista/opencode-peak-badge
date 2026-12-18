// Psychoscript settings sync for the Desktop GUI. The server owns the shared
// settings; this module keeps a local optimistic copy, debounces writes,
// ignores event echoes, refreshes after skipped events, and isolates reads
// and writes per connected server with generation tokens.

import {
  clearDebugLog as clearServerDebugLog,
  errorMessage,
  fetchDebugInfo,
  fetchSettings,
  fetchVersion,
  resetSettings as resetServerSettings,
  saveSettings as saveServerSettings,
  settingsFromEvent,
} from "./api"
import { settingsContract } from "./lib/contracts"
import type { DebugInfo } from "./lib/format"
import { decideIncomingSettings } from "./lib/rpc-wire"
import { sanitizeSettings, type PeakBadgeSettings } from "./lib/settings"

const SAVE_DEBOUNCE_SECONDS = 0.2

export type GuiSettingsSyncOptions = {
  readonly Server: ServerService
  readonly Sessions: SessionsService
  readonly Servers: ServersService
  readonly onChange: () => void
  readonly onSettings?: (next: PeakBadgeSettings) => void
  readonly onSaveError?: (message: string) => void
}

export type GuiSettingsSync = {
  getSettings(): PeakBadgeSettings
  getError(): string | undefined
  getVersion(): string | undefined
  getDebugInfo(): DebugInfo | undefined
  start(): void
  refresh(force?: boolean): Promise<void>
  save(next: PeakBadgeSettings): void
  reset(): Promise<void>
  refreshDebug(): Promise<void>
  clearDebug(): Promise<void>
  stop(): void
}

type SyncState = {
  settings: PeakBadgeSettings
  error: string | undefined
  version: string | undefined
  debugInfo: DebugInfo | undefined
  started: boolean
  stopped: boolean
  generation: number
  targetServerKey: string | undefined
  resetting: boolean
  resetSending: boolean
  inFlight: boolean
  pending: PeakBadgeSettings | undefined
  saveTimer: TaskHandle | undefined
  skippedSettingsEvent: boolean
  connections: Connection[]
}

type SyncRuntime = {
  readonly options: GuiSettingsSyncOptions
  readonly state: SyncState
}

function createSyncState(): SyncState {
  return {
    settings: sanitizeSettings(undefined),
    error: undefined,
    version: undefined,
    debugInfo: undefined,
    started: false,
    stopped: false,
    generation: 0,
    targetServerKey: undefined,
    resetting: false,
    resetSending: false,
    inFlight: false,
    pending: undefined,
    saveTimer: undefined,
    skippedSettingsEvent: false,
    connections: [],
  }
}

function currentTarget(rt: SyncRuntime): string | undefined {
  return rt.options.Sessions.Routed()?.serverId ?? rt.options.Servers.Current() ?? undefined
}

function isBusy(state: SyncState): boolean {
  return (
    state.resetting ||
    state.inFlight ||
    state.pending !== undefined ||
    state.saveTimer !== undefined
  )
}

function fireChange(rt: SyncRuntime): void {
  rt.options.onChange()
}

function applyServer(rt: SyncRuntime, next: PeakBadgeSettings): void {
  rt.state.settings = sanitizeSettings(next)
  rt.state.error = undefined
  rt.options.onSettings?.(rt.state.settings)
  fireChange(rt)
  // Server writes (settings saves/resets) append to the debug log; refresh
  // its size after confirmed server values land so the Debug row stays current.
  void refreshDebugInfo(rt)
}

function cancelSaveTimer(state: SyncState): void {
  if (state.saveTimer === undefined) return
  task.cancel(state.saveTimer)
  state.saveTimer = undefined
}

function drainSkippedEvent(rt: SyncRuntime): void {
  if (!rt.state.skippedSettingsEvent || isBusy(rt.state) || rt.state.stopped) return
  rt.state.skippedSettingsEvent = false
  void refreshSettings(rt, true)
}

function continueQueue(rt: SyncRuntime): void {
  const state = rt.state
  if (state.stopped) return
  if (state.resetting) {
    if (!state.inFlight && !state.resetSending) void runReset(rt)
    return
  }
  if (state.inFlight) return
  if (state.pending !== undefined && state.saveTimer === undefined) {
    task.spawn(async () => {
      await flushPending(rt)
    })
    return
  }
  drainSkippedEvent(rt)
}

async function flushPending(rt: SyncRuntime): Promise<void> {
  const state = rt.state
  if (state.stopped || state.inFlight || state.resetting) return
  if (state.pending === undefined) {
    drainSkippedEvent(rt)
    return
  }
  const value = state.pending
  state.pending = undefined
  const gen = state.generation
  const target = state.targetServerKey
  state.inFlight = true
  try {
    const saved = await saveServerSettings(rt.options.Server, target, value)
    if (state.stopped || gen !== state.generation) return
    if (state.pending === undefined && state.saveTimer === undefined && !state.resetting) {
      applyServer(rt, saved)
    }
  } catch (cause) {
    if (state.stopped || gen !== state.generation) return
    const message = errorMessage(cause)
    state.error = message
    rt.options.onSaveError?.(message)
    fireChange(rt)
    if (!state.resetting && state.pending === undefined && state.saveTimer === undefined) {
      await refreshSettings(rt, true)
    }
  } finally {
    if (!state.stopped && gen === state.generation) {
      state.inFlight = false
      continueQueue(rt)
    }
  }
}

async function refreshSettings(rt: SyncRuntime, force = false): Promise<void> {
  const state = rt.state
  const gen = state.generation
  const target = state.targetServerKey
  try {
    const [next, nextVersion] = await Promise.all([
      fetchSettings(rt.options.Server, target),
      fetchVersion(rt.options.Server, target),
    ])
    if (state.stopped || gen !== state.generation) return
    state.version = nextVersion
    if (!force && isBusy(state)) {
      state.error = undefined
      state.skippedSettingsEvent = true
      fireChange(rt)
      return
    }
    applyServer(rt, next)
  } catch (cause) {
    if (state.stopped || gen !== state.generation) return
    state.error = errorMessage(cause)
    fireChange(rt)
  }
}

function scheduleSave(rt: SyncRuntime, next: PeakBadgeSettings): void {
  const state = rt.state
  const value = sanitizeSettings(next)
  // Optimistic local update first so the badge and settings page react
  // immediately; the server response confirms the canonical object.
  state.settings = value
  state.error = undefined
  state.pending = value
  rt.options.onSettings?.(state.settings)
  fireChange(rt)
  cancelSaveTimer(state)
  state.saveTimer = task.delay(SAVE_DEBOUNCE_SECONDS, () => {
    state.saveTimer = undefined
    task.spawn(async () => {
      await flushPending(rt)
    })
  })
}

async function runReset(rt: SyncRuntime): Promise<void> {
  const state = rt.state
  if (state.stopped || !state.resetting || state.resetSending || state.inFlight) return
  state.resetSending = true
  const gen = state.generation
  const target = state.targetServerKey
  try {
    const saved = await resetServerSettings(rt.options.Server, target)
    if (state.stopped || gen !== state.generation) return
    if (state.pending === undefined && state.saveTimer === undefined) {
      applyServer(rt, saved)
    }
  } catch (cause) {
    if (state.stopped || gen !== state.generation) return
    const message = errorMessage(cause)
    state.error = message
    rt.options.onSaveError?.(message)
    fireChange(rt)
    await refreshSettings(rt, true)
  } finally {
    if (gen === state.generation) state.resetSending = false
    if (!state.stopped && gen === state.generation) {
      state.resetting = false
      continueQueue(rt)
    }
  }
}

function resetSharedSettings(rt: SyncRuntime): Promise<void> {
  const state = rt.state
  if (state.resetting) return Promise.resolve()
  state.resetting = true
  cancelSaveTimer(state)
  state.pending = undefined
  state.settings = sanitizeSettings(undefined)
  rt.options.onSettings?.(state.settings)
  fireChange(rt)
  return runReset(rt)
}

function handleSettingsEvent(rt: SyncRuntime, event: ServerEvent): void {
  const state = rt.state
  if (state.stopped) return
  if (state.targetServerKey !== undefined && event.serverId && event.serverId !== state.targetServerKey) {
    return
  }
  const incoming = settingsFromEvent(event.data) ?? settingsFromEvent(event)
  if (incoming === undefined) return
  const decision = decideIncomingSettings(incoming, state.settings, isBusy(state))
  if (decision === "ignore") return
  if (decision === "defer") {
    state.skippedSettingsEvent = true
    return
  }
  applyServer(rt, incoming)
}

async function refreshDebugInfo(rt: SyncRuntime): Promise<void> {
  const state = rt.state
  const gen = state.generation
  const target = state.targetServerKey
  try {
    const info = await fetchDebugInfo(rt.options.Server, target)
    if (state.stopped || gen !== state.generation) return
    if (info?.path === state.debugInfo?.path && info?.bytes === state.debugInfo?.bytes) return
    state.debugInfo = info
    fireChange(rt)
  } catch {
    // Keep the last known debug info; the main settings error reports outages.
  }
}

async function clearDebugLog(rt: SyncRuntime): Promise<void> {
  const state = rt.state
  const gen = state.generation
  const target = state.targetServerKey
  await clearServerDebugLog(rt.options.Server, target)
  if (state.stopped || gen !== state.generation) return
  state.debugInfo = undefined
  await refreshDebugInfo(rt)
  fireChange(rt)
}

function watchServerChange(rt: SyncRuntime): void {
  const state = rt.state
  if (state.stopped) return
  const next = currentTarget(rt)
  if (next === state.targetServerKey) return
  state.targetServerKey = next
  state.generation += 1
  cancelSaveTimer(state)
  state.pending = undefined
  state.skippedSettingsEvent = false
  state.inFlight = false
  state.resetting = false
  state.resetSending = false
  state.settings = sanitizeSettings(undefined)
  state.error = undefined
  state.version = undefined
  state.debugInfo = undefined
  rt.options.onSettings?.(state.settings)
  fireChange(rt)
  void refreshSettings(rt)
  void refreshDebugInfo(rt)
}

function startSync(rt: SyncRuntime): void {
  const state = rt.state
  if (state.started) return
  state.started = true
  state.stopped = false
  state.targetServerKey = currentTarget(rt)
  const { Server, Sessions, Servers } = rt.options
  state.connections.push(
    Server.OnEvent(`rpc.${settingsContract.id}.updated`, { server: "*" }).Connect((event) =>
      handleSettingsEvent(rt, event),
    ),
    Server.Connected.Connect((connected) => {
      if (!connected || state.stopped) return
      void refreshSettings(rt)
      void refreshDebugInfo(rt)
    }),
    Sessions.RoutedChanged.Connect(() => watchServerChange(rt)),
    Servers.Changed.Connect(() => watchServerChange(rt)),
  )
  void refreshSettings(rt)
  void refreshDebugInfo(rt)
}

function stopSync(rt: SyncRuntime): void {
  const state = rt.state
  state.stopped = true
  state.started = false
  state.generation += 1
  state.inFlight = false
  state.resetting = false
  state.resetSending = false
  cancelSaveTimer(state)
  state.pending = undefined
  if (state.connections.length === 0) return
  for (const connection of state.connections) connection.Disconnect()
  state.connections.length = 0
}

export function createGuiSettingsSync(options: GuiSettingsSyncOptions): GuiSettingsSync {
  const runtime: SyncRuntime = { options, state: createSyncState() }
  return {
    getSettings: () => runtime.state.settings,
    getError: () => runtime.state.error,
    getVersion: () => runtime.state.version,
    getDebugInfo: () => runtime.state.debugInfo,
    start: () => startSync(runtime),
    refresh: (force) => refreshSettings(runtime, force),
    save: (next) => scheduleSave(runtime, next),
    reset: () => resetSharedSettings(runtime),
    refreshDebug: () => refreshDebugInfo(runtime),
    clearDebug: () => clearDebugLog(runtime),
    stop: () => stopSync(runtime),
  }
}
