import { Command, Plugin, SettingsPage, Slot, createKeyed } from "@opencode/plugin/gui"
import type { MountedSession, SessionScreen } from "@opencode/plugin/gui"
import { Show, createMemo, createSignal, onCleanup } from "solid-js"
import { badgeForModels, badgeLabel, currentNow, runningSubagentRefs, type BadgeState, type ModelRef } from "./core"
import { createSettingsSync } from "./settings-client"
import { resolveSettings, sanitizeSettings, type PeakBadgeSettings } from "./settings"
import { PeakBadgeSettingsPage } from "./settings-page"

type BadgeView = { state: BadgeState | undefined; model: ModelRef | undefined }

type SessionInput = {
  readonly session: MountedSession
  readonly screen: SessionScreen
  readonly active?: boolean
}

type HeaderInput = SessionInput & {
  readonly active: boolean
  readonly compact: boolean
}

const chipStyle = {
  display: "inline-flex",
  "align-items": "center",
  gap: "4px",
  "font-size": "11px",
  "font-weight": "600",
  "letter-spacing": "0.02em",
  "white-space": "nowrap",
}

// Light surfaces need a deeper orange to keep AA contrast (~6.3:1 on white);
// dark surfaces can use the brighter brand orange (~7.7:1 on #161616). The hex
// fallbacks keep the badge orange on Desktop builds without the v2 palette.
const PEAK_COLOR_LIGHT = "var(--v2-orange-1000, #954c27)"
const PEAK_COLOR_DARK = "var(--v2-orange-600, #ff8648)"

function peakColor(mode: "light" | "dark"): string {
  return mode === "dark" ? PEAK_COLOR_DARK : PEAK_COLOR_LIGHT
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const

// 24-hour local time, independent of the app locale: the tooltip text is
// English on every surface.
function clockTime(date: Date): string {
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`
}

function toRef(model: { providerID?: string; id?: string } | null | undefined): ModelRef | undefined {
  return model?.providerID && model.id ? { providerID: model.providerID, id: model.id } : undefined
}

function fromComposer(model: { providerID: string; modelID: string } | undefined): ModelRef | undefined {
  return model ? { providerID: model.providerID, id: model.modelID } : undefined
}

const SAVE_DEBOUNCE_MS = 200

export default Plugin.define({
  setup(ctx) {
    // The server is the single source of truth; both this window and the TUI
    // edit the same settings object through the RPC.
    const [settings, setSettings] = createSignal<PeakBadgeSettings>(sanitizeSettings(undefined))
    const [error, setError] = createSignal<string>()
    const resolved = createMemo(() => resolveSettings(settings()))
    const pollSeconds = createMemo(() => resolved().pollSeconds)
    const fakeTime = createMemo(() => resolved().fakeTime)

    let saveTimer: ReturnType<typeof setTimeout> | undefined
    let saveInFlight = 0
    let saveChain: Promise<void> = Promise.resolve()
    let resetting = false
    let skippedSettingsEvent = false

    const sync = createSettingsSync({
      client: () => ctx.client,
      set: (next) => {
        setSettings(next)
        setError(undefined)
      },
      canApply: () => saveTimer === undefined && saveInFlight === 0,
      acceptEvent: (incoming) => {
        // Our own echo is already the local value.
        if (JSON.stringify(incoming) === JSON.stringify(settings())) return false
        // Ignore a server update while this window has an edit queued or in
        // flight: it would otherwise overwrite the text the user is typing.
        if (saveTimer !== undefined || saveInFlight > 0) {
          skippedSettingsEvent = true
          return false
        }
        return true
      },
      onLoadError: (message) => setError(message),
      onSaveError: (message) => {
        setError(message)
        ctx.toast.show({
          title: "Peak Badge settings",
          description: "Could not save the shared settings. Showing the server's values.",
          variant: "error",
        })
      },
    })

    sync.connect()

    // Text fields save after a short debounce so a burst of keystrokes does not
    // hit the server for every character. The local signal updates first, so
    // the badge and the settings page react immediately.
    function saveSettings(next: PeakBadgeSettings): void {
      const value = sanitizeSettings(next)
      setSettings(value)
      clearTimeout(saveTimer)
      saveTimer = setTimeout(() => {
        saveTimer = undefined
        saveInFlight += 1
        saveChain = saveChain
          .then(() => sync.save(value))
          .finally(() => {
            saveInFlight -= 1
            if (saveInFlight === 0 && saveTimer === undefined && skippedSettingsEvent) {
              skippedSettingsEvent = false
              void sync.refresh()
            }
          })
      }, SAVE_DEBOUNCE_MS)
    }

    function resetSettings(): void {
      if (resetting) return
      clearTimeout(saveTimer)
      saveTimer = undefined
      resetting = true
      // Show the defaults immediately; the response confirms them and a failure
      // refreshes the server's actual value.
      setSettings(sanitizeSettings(undefined))
      saveChain = saveChain
        .then(() => sync.reset())
        .finally(() => {
          resetting = false
          if (saveInFlight === 0 && saveTimer === undefined && skippedSettingsEvent) {
            skippedSettingsEvent = false
            void sync.refresh()
          }
        })
    }

    const [tick, setTick] = createSignal(currentNow(fakeTime()).getTime())
    const [defaultModel, setDefaultModel] = createSignal<ModelRef | undefined>(undefined)
    // Sessions whose data store has already been asked to sync. Mirrors the TUI
    // adapter so a missing model does not trigger a sync on every tick.
    const synced = new Set<string>()

    function ensureSynced(
      data: { sync(sessionID: string): Promise<void> },
      key: string,
      sessionID: string,
    ): void {
      if (synced.has(key)) return
      synced.add(key)
      void data.sync(sessionID).catch(() => synced.delete(key))
    }

    function badgeText(view: BadgeView): string {
      const current = resolved()
      if (!current.enabled) return ""
      const model = current.showModel && view.model ? `${view.model.providerID}/${view.model.id}` : ""
      return [badgeLabel(view.state, new Date(tick()), current.showCountdown), model].filter(Boolean).join(" ")
    }

    function badgeColor(state: BadgeState | undefined): string | undefined {
      return state?.peak ? peakColor(ctx.appearance.mode()) : undefined
    }

    // The tooltip says when the badge changes next. The configured windows are
    // UTC, but the transition is shown in the user's local clock: that is the
    // time they see and care about. The plugin's UI text is English, so the
    // weekday is fixed rather than following the app locale. A weekday appears
    // only when the change is not later the same local day, as in a weekend gap.
    function tooltipText(state: BadgeState | undefined): string | undefined {
      if (!state) return undefined
      const base = state.peak ? "Peak" : "Off-peak"
      if (state.until === undefined) return base
      const until = new Date(state.until)
      const now = new Date(tick())
      const time = clockTime(until)
      const sameDay =
        until.getFullYear() === now.getFullYear() &&
        until.getMonth() === now.getMonth() &&
        until.getDate() === now.getDate()
      if (sameDay) return `${base} until ${time}`
      return `${base} until ${WEEKDAYS[until.getDay()]} ${time}`
    }

    function sessionMainModel(input: SessionInput): ModelRef | undefined {
      // A cached, hidden timeline has no reliable composer model; use the
      // session's committed model there instead.
      const composer = input.active === false ? undefined : fromComposer(input.screen.composer.model())
      if (composer) return composer
      const data = input.session.server.data.session
      const ref = toRef(data.get(input.session.id)?.model)
      if (!ref) ensureSynced(data, input.session.key, input.session.id)
      return ref
    }

    function childModel(input: SessionInput, sessionID: string): ModelRef | undefined {
      const data = input.session.server.data.session
      const ref = toRef(data.get(sessionID)?.model)
      if (!ref) ensureSynced(data, `${input.session.server.id}\n${sessionID}`, sessionID)
      return ref
    }

    function sessionView(input: SessionInput): BadgeView {
      const current = resolved()
      const main = sessionMainModel(input)
      const children = current.subagents
        ? runningSubagentRefs({
            sessionID: input.session.id,
            family: (id) => input.session.server.data.session.family(id),
            status: (id) => input.session.server.data.session.status(id),
            model: (id) => childModel(input, id),
          })
        : []
      const state = badgeForModels({
        now: new Date(tick()),
        rules: current.rules,
        labels: current.labels,
        main,
        subagents: children,
        alwaysShow: current.alwaysShow,
      })
      return { state, model: main }
    }

    function HeaderBadge(props: { input: HeaderInput }) {
      const view = createMemo(() => sessionView(props.input))
      return (
        <Show when={badgeText(view())}>
          {(text) => (
            <ctx.ui.Tooltip value={tooltipText(view().state) ?? text()}>
              <span
                style={{ ...chipStyle, color: badgeColor(view().state) }}
                aria-label={props.input.compact ? text() : undefined}
              >
                <Show when={view().state}>
                  {(state) => (
                    <Show when={state().peak} fallback={<ctx.ui.Icon name="circle-check" size="small" />}>
                      <ctx.ui.Icon name="warning" size="small" />
                    </Show>
                  )}
                </Show>
                <Show when={!props.input.compact}>{text()}</Show>
              </span>
            </ctx.ui.Tooltip>
          )}
        </Show>
      )
    }

    const homeView = createMemo<BadgeView>(() => {
      const current = resolved()
      const main = defaultModel()
      const state = badgeForModels({
        now: new Date(tick()),
        rules: current.rules,
        labels: current.labels,
        main,
        subagents: [],
        alwaysShow: current.alwaysShow,
      })
      return { state, model: main }
    })

    function HomeBadge() {
      return (
        <Show when={badgeText(homeView())}>
          {(text) => (
            <ctx.ui.Tooltip value={tooltipText(homeView().state) ?? text()}>
              <span style={{ color: badgeColor(homeView().state) }}>{text()}</span>
            </ctx.ui.Tooltip>
          )}
        </Show>
      )
    }

    async function refreshDefaultModel(): Promise<void> {
      try {
        const result = await ctx.client.model.default()
        setDefaultModel(toRef(result.data))
      } catch {
        // Keep the previous value when the server is unreachable.
      }
    }

    void refreshDefaultModel()

    function builtinData() {
      try {
        for (const id of ctx.servers.list()) {
          const server = ctx.servers.get(id)
          if (server?.builtin) return server.data
        }
      } catch {
        // The app interface may not be mounted yet.
      }
      return undefined
    }

    createKeyed(
      () => builtinData(),
      (data) => {
        onCleanup(data.on("model.updated", () => void refreshDefaultModel()))
        onCleanup(data.on("server.connected", () => sync.connect()))
      },
    )

    createKeyed(
      () => pollSeconds(),
      (seconds) => {
        const timer = setInterval(() => {
          if (!resolved().enabled) return
          setTick(currentNow(fakeTime()).getTime())
          // The Home screen has no composer model, so the server default is the only
          // source available there. Refresh it while no session is routed.
          if (!ctx.sessions.current()) void refreshDefaultModel()
        }, seconds * 1000)
        onCleanup(() => clearInterval(timer))
      },
    )

    createKeyed(
      () => fakeTime(),
      (value) => setTick(currentNow(value).getTime()),
    )

    ctx.add(SettingsPage, {
      id: "peak-badge",
      icon: "sliders",
      get title() {
        return "Peak Badge"
      },
      get entries() {
        return [
          {
            id: "peak-badge",
            title: "Peak Badge",
            description: "Peak hours, models and badge settings",
            keywords: "peak off-peak deepseek",
          },
          { id: "peak-badge-enabled", title: "Enabled", description: "Show the badge and poll for state" },
          { id: "peak-badge-windows", title: "Peak windows", description: "UTC windows when the badge is peak" },
          { id: "peak-badge-weekdays", title: "Weekdays only", description: "Weekends are off-peak" },
          { id: "peak-badge-models", title: "Models", description: "Tracked model ids and patterns" },
          { id: "peak-badge-subagents", title: "Include subagents", description: "Running subagents can make the parent peak" },
          { id: "peak-badge-always-show", title: "Show unmatched models", description: "Badge the main model without a matching rule" },
          { id: "peak-badge-label-peak", title: "Peak label", description: "Text shown when peak" },
          { id: "peak-badge-label-off", title: "Off-peak label", description: "Text shown when off-peak" },
          { id: "peak-badge-show-model", title: "Show model in badge", description: "Append provider/model to the badge" },
          { id: "peak-badge-show-countdown", title: "Show countdown in badge", description: "Append time until the next state change" },
          { id: "peak-badge-poll", title: "Poll seconds", description: "Badge recompute interval" },
          { id: "peak-badge-fake-time", title: "Fake time", description: "Fixed time for testing" },
          { id: "peak-badge-debug", title: "Debug logging", description: "Write [peak-badge] lines to the server log file" },
          { id: "peak-badge-debug-path", title: "Log file", description: "Path of the debug log on the server" },
          { id: "peak-badge-debug-clear", title: "Clear debug log", description: "Remove the current debug log file" },
          { id: "peak-badge-reset", title: "Reset settings", description: "Restore the built-in settings" },
        ]
      },
      render: () => (
        <PeakBadgeSettingsPage
          settings={settings}
          save={saveSettings}
          reset={resetSettings}
          refresh={() => void sync.refresh(true)}
          error={error}
        />
      ),
    })

    ctx.add(Command, () => ({
      id: "settings",
      title: "Peak Badge settings",
      description: "Peak windows, models, labels and refresh",
      group: "Peak Badge",
      run: () => ctx.layout.settings("peak-badge"),
    }))

    ctx.add(Slot, {
      at: "session.header",
      order: 100,
      render: (input) => <HeaderBadge input={input} />,
    })

    ctx.add(Slot, {
      at: "window.bottom",
      order: 10,
      render: () => (
        <Show when={!ctx.sessions.current()}>
          <HomeBadge />
        </Show>
      ),
    })

    return () => {
      sync.stop()
      clearTimeout(saveTimer)
    }
  },
})
