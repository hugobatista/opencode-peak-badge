/** @jsxImportSource @opentui/solid */
import { Plugin } from "@opencode/plugin/tui"
import type { Context } from "@opencode/plugin/tui/context"
import { watch } from "node:fs"
import { readFile } from "node:fs/promises"
import { homedir } from "node:os"
import { join } from "node:path"
import { createEffect, createMemo, createRoot, createSignal, onCleanup } from "solid-js"
import {
  badgeForModels,
  badgeLabel,
  currentNow,
  runningSubagentRefs,
  type BadgeState,
  type ModelRef,
} from "../gui/lib/core"
import { createSettingsSync } from "./settings-client"
import { resolveSettings, sanitizeSettings, type PeakBadgeSettings } from "../gui/lib/settings"
import { createDebugClient, type DebugInfo } from "./debug-client"
import { openPeakBadgeSettings, type SettingsDialogState } from "./settings-dialog"

type BadgeView = { state: BadgeState | undefined; model: ModelRef | undefined }

// OpenCode stores its TUI state under `<XDG_STATE_HOME>/opencode` (default
// `~/.local/state/opencode`). The model picker writes the last chosen model to
// `model.json` there immediately, while the session only commits the model to
// the server on prompt. Reading it lets the badge follow the picker without
// waiting for a prompt.
function stateDir(): string {
  const base = process.env.XDG_STATE_HOME ?? join(homedir(), ".local", "state")
  return join(base, "opencode")
}

export default Plugin.define({
  id: "peak-badge",
  setup(ctx: Context) {
    // Settings are shared with the desktop app through the plugin's server
    // RPC. The local signal is the optimistic value used by the badge and the
    // /peak-badge editor; events replace it with the server's canonical copy.
    const [settings, setSettings] = createSignal<PeakBadgeSettings>(sanitizeSettings(undefined))

    function resolved() {
      return resolveSettings(settings())
    }

    function now(): Date {
      // The environment variable is a TUI-only test override; the shared
      // setting is the normal source.
      const env = process.env.OPENCODE_PEAK_HOURS_FAKE_TIME
      return currentNow(env || resolved().fakeTime)
    }

    // A save or reset is in flight; an older get response or event must not
    // overwrite the value the editor just applied.
    let saving = false

    const sync = createSettingsSync({
      client: () => ctx.client,
      location: () => ctx.location,
      set: setSettings,
      canApply: () => !saving,
      onSaveError: (message) => {
        ctx.ui.toast.show({
          variant: "error",
          message: `Peak Badge settings: ${message}`,
        })
      },
    })

    sync.connect()

    const debug = createDebugClient(() => ctx.client, () => ctx.location)
    let debugInfo: DebugInfo | undefined
    async function refreshDebugInfo(): Promise<void> {
      debugInfo = await debug.info()
    }
    void refreshDebugInfo()

    const refreshSettings = () => sync.refresh()

    async function saveSettings(next: PeakBadgeSettings): Promise<void> {
      saving = true
      try {
        await sync.save(next)
        await refreshDebugInfo()
      } finally {
        saving = false
      }
    }

    async function resetSettings(): Promise<void> {
      saving = true
      try {
        await sync.reset()
        await refreshDebugInfo()
      } finally {
        saving = false
      }
    }

    async function clearDebug(): Promise<void> {
      await debug.clear()
      await refreshDebugInfo()
    }

    const settingsState: SettingsDialogState = {
      settings,
      save: saveSettings,
      reset: resetSettings,
      debugInfo: () => debugInfo,
      clearDebug,
    }

    // `mode: "global"` is required for palette and slash commands; the default
    // base mode hides them outside its input mode.
    ctx.keymap.layer(() => ({
      mode: "global",
      commands: [
        {
          id: "peak-badge.settings",
          title: "Peak Badge settings",
          description: "Peak windows, models, labels and refresh",
          group: "Peak Badge",
          bind: false,
          palette: true,
          slash: { name: "peak-badge", aliases: ["peakbadge"] },
          run: () => openPeakBadgeSettings(ctx, settingsState),
        },
      ],
    }))

    const [tick, setTick] = createSignal(now().getTime())
    const [version, setVersion] = createSignal(0)
    // `homePick` mirrors the TUI's last picked model (model.json `recent[0]`);
    // `defaultModel` is the server's fallback from `client.model.default()`.
    const [homePick, setHomePick] = createSignal<ModelRef | undefined>(undefined)
    const [defaultModel, setDefaultModel] = createSignal<ModelRef | undefined>(undefined)

    // Models committed to the server for a session (from session events or the
    // reactive store). They always win over the transient model.json pick.
    const committed = new Map<string, ModelRef>()
    // Transient picks from model.json, applied only to the active session.
    const picked = new Map<string, ModelRef>()
    const synced = new Set<string>()
    let activeSessionID: string | undefined
    let lastAppliedKey: string | undefined
    let debounceTimer: ReturnType<typeof setTimeout> | undefined

    async function applyRecentModel(): Promise<void> {
      const dir = stateDir()
      try {
        const raw = await readFile(join(dir, "model.json"), "utf8")
        const parsed = JSON.parse(raw) as { recent?: Array<{ providerID?: string; modelID?: string }> }
        const recent = parsed.recent?.find((model) => model?.providerID && model?.modelID)
        const key = recent ? `${recent.providerID}/${recent.modelID}` : undefined
        if (key === lastAppliedKey) return
        lastAppliedKey = key
        const ref = recent ? { providerID: recent.providerID!, id: recent.modelID! } : undefined
        setHomePick(ref)
        if (activeSessionID) {
          if (ref) picked.set(activeSessionID, ref)
          else picked.delete(activeSessionID)
        }
        setVersion((value) => value + 1)
      } catch {
        // No model.json yet (or unreadable): keep the default-model fallback.
        // Reset a previously applied pick so a recreated file is re-read.
        if (lastAppliedKey !== undefined) {
          lastAppliedKey = undefined
          setHomePick(undefined)
          if (activeSessionID) picked.delete(activeSessionID)
          setVersion((value) => value + 1)
        }
      }
    }

    function scheduleModelRefresh(): void {
      clearTimeout(debounceTimer)
      debounceTimer = setTimeout(() => void applyRecentModel(), 100)
    }

    // The TUI writes model.json atomically (temp file plus rename) and the
    // filesystem reports the temp name, so watch the directory and debounce.
    const homeWatcher = (() => {
      try {
        return watch(stateDir(), () => scheduleModelRefresh())
      } catch {
        // The state directory may not exist yet; the poll interval covers it.
        return undefined
      }
    })()

    void applyRecentModel()

    // The server default is an async, non-reactive client call, so it is cached
    // in a signal and re-fetched on `model.updated`.
    async function refreshHomeModel(): Promise<void> {
      try {
        const result = await ctx.client.model.default()
        const info = result.data
        setDefaultModel(
          info?.providerID && info.id ? { providerID: info.providerID, id: info.id } : undefined,
        )
      } catch {
        // Keep the previous value when the server is unreachable.
      }
    }
    void refreshHomeModel()

    function trackModel(
      sessionID: string | undefined,
      model: { providerID?: string; id?: string } | undefined,
    ): void {
      if (!sessionID || !model?.providerID || !model.id) return
      const ref: ModelRef = { providerID: model.providerID, id: model.id }
      // A committed session model is authoritative over a stale model.json pick.
      const hadPick = picked.delete(sessionID)
      const prev = committed.get(sessionID)
      committed.set(sessionID, ref)
      if (hadPick || !prev || prev.providerID !== ref.providerID || prev.id !== ref.id) {
        setVersion((value) => value + 1)
      }
    }

    function ensureSynced(sessionID: string): void {
      if (synced.has(sessionID)) return
      synced.add(sessionID)
      void ctx.data.session.sync(sessionID).catch(() => synced.delete(sessionID))
    }

    function sessionModel(sessionID: string): ModelRef | undefined {
      const tracked = committed.get(sessionID)
      if (tracked) return tracked
      const model = ctx.data.session.get(sessionID)?.model
      if (model?.providerID && model.id) return { providerID: model.providerID, id: model.id }
      ensureSynced(sessionID)
      return undefined
    }

    function homeRef(): ModelRef | undefined {
      return homePick() ?? defaultModel()
    }

    function mainRef(sessionID: string | undefined): ModelRef | undefined {
      if (sessionID) {
        const pick = picked.get(sessionID)
        if (pick) return pick
        const model = sessionModel(sessionID)
        if (model) return model
      }
      return homeRef()
    }

    function childRefs(sessionID: string): ModelRef[] {
      if (!resolved().subagents) return []
      return runningSubagentRefs({
        sessionID,
        family: (id) => ctx.data.session.family(id),
        status: (id) => ctx.data.session.status(id),
        model: sessionModel,
      })
    }

    function badgeView(sessionID: string | undefined): BadgeView {
      // Reading `version` keeps event-driven model changes tracked by the memo.
      version()
      if (sessionID !== activeSessionID) {
        // Entering a session drops any pick left over from another one; the
        // session's committed model (once known) is used instead.
        if (sessionID) picked.delete(sessionID)
        activeSessionID = sessionID
      }
      const current = resolved()
      const main = mainRef(sessionID)
      const state = badgeForModels({
        now: new Date(tick()),
        rules: current.rules,
        labels: current.labels,
        main,
        subagents: sessionID ? childRefs(sessionID) : [],
        alwaysShow: current.alwaysShow,
      })
      return { state, model: main }
    }

    function badge(sessionID: string | undefined): BadgeState | undefined {
      return badgeView(sessionID).state
    }

    function badgeText(view: BadgeView): string {
      const current = resolved()
      if (!current.enabled) return ""
      const model = current.showModel && view.model ? `${view.model.providerID}/${view.model.id}` : ""
      return [badgeLabel(view.state, new Date(tick()), current.showCountdown), model].filter(Boolean).join(" ")
    }

    function renderBadge(sessionID: string | undefined) {
      const view = createMemo(() => badgeView(sessionID))
      return (
        <text fg={view().state?.peak ? ctx.theme.text.feedback.warning.base : ctx.theme.text.muted}>
          {badgeText(view())}
        </text>
      )
    }

    const disposeEvents = [
      ctx.data.on("model.updated", () => {
        void refreshHomeModel()
      }),
      ctx.data.on("session.created", (event) => {
        trackModel(event.data.sessionID, event.data.model)
      }),
      ctx.data.on("session.model.selected", (event) => {
        trackModel(event.data.sessionID, event.data.model)
      }),
      ctx.data.on("session.deleted", (event) => {
        const changed = committed.delete(event.data.sessionID)
        const hadPick = picked.delete(event.data.sessionID)
        synced.delete(event.data.sessionID)
        if (changed || hadPick) setVersion((value) => value + 1)
      }),
      ctx.data.on("server.connected", () => sync.connect()),
    ]

    const disposeSessionSlot = ctx.ui.slot({
      append: "prompt.footer.status",
      render: (input) => (input.sessionID ? renderBadge(input.sessionID) : null),
    })
    const disposeHomeSlot = ctx.ui.slot({
      append: "home.footer.status",
      render: () => renderBadge(undefined),
    })

    // Recompute the badge on the shared poll interval and update immediately
    // when a settings event changes the poll interval or the fake clock. The
    // effect needs its own root because plugin setup runs outside a Solid owner.
    let pollTimer: ReturnType<typeof setInterval> | undefined
    const disposeTimer = createRoot((dispose) => {
      createEffect(() => {
        const current = resolved()
        setTick(now().getTime())
        clearInterval(pollTimer)
        pollTimer = setInterval(() => {
          if (!resolved().enabled) return
          setTick(now().getTime())
          // Safety net in case a filesystem event is missed.
          void applyRecentModel()
        }, current.pollSeconds * 1000)
        onCleanup(() => clearInterval(pollTimer))
      })
      return dispose
    })

    __test.badge = badge
    __test.badgeText = (sessionID?: string) => badgeText(badgeView(sessionID))
    __test.refresh = (date?: Date) => setTick((date ?? now()).getTime())
    __test.applyRecentModel = applyRecentModel
    __test.refreshHomeModel = refreshHomeModel
    __test.refreshSettings = refreshSettings

    return () => {
      disposeTimer()
      clearInterval(pollTimer)
      sync.stop()
      for (const dispose of disposeEvents) dispose()
      disposeSessionSlot()
      disposeHomeSlot()
      clearTimeout(debounceTimer)
      homeWatcher?.close()
    }
  },
})

// Test hook. The plugin loader reads the default export only; named exports are ignored.
export const __test: {
  badge: ((sessionID?: string) => BadgeState | undefined) | undefined
  badgeText: ((sessionID?: string) => string) | undefined
  refresh: ((date?: Date) => void) | undefined
  applyRecentModel: (() => Promise<void>) | undefined
  refreshHomeModel: (() => Promise<void>) | undefined
  refreshSettings: (() => Promise<void>) | undefined
} = {
  badge: undefined,
  badgeText: undefined,
  refresh: undefined,
  applyRecentModel: undefined,
  refreshHomeModel: undefined,
  refreshSettings: undefined,
}
