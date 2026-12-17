import { Index, Show, createSignal, type Accessor } from "solid-js"
import { usePlugin } from "@opencode/plugin/gui"
import type { WindowSpec } from "./core"
import { createDebugClient, type DebugInfo } from "./debug-client"
import { DebugSection } from "./debug-section"
import { PLUGIN_VERSION } from "./version"
import {
  isHHMM,
  isValidFakeTime,
  isValidModelLine,
  isValidPollSeconds,
  type PeakBadgeSettings,
} from "./settings"

export type PeakBadgeSettingsPageProps = {
  readonly settings: Accessor<PeakBadgeSettings>
  readonly save: (next: PeakBadgeSettings) => void
  readonly reset: () => void
  readonly refresh: () => void
  readonly error: Accessor<string | undefined>
}

type UpdateSettings = (mutate: (next: PeakBadgeSettings) => void) => void

/** Settings → Peak Badge. The TUI edits the same shared server settings. */
export function PeakBadgeSettingsPage(props: PeakBadgeSettingsPageProps) {
  const plugin = usePlugin()
  const ui = plugin.ui
  const debug = createDebugClient(() => plugin.client)
  const [debugInfo, setDebugInfo] = createSignal<DebugInfo>()
  void debug.info().then(setDebugInfo)

  function update(mutate: (next: PeakBadgeSettings) => void) {
    const next = { ...props.settings() }
    mutate(next)
    props.save(next)
  }

  async function reset() {
    const confirmed = await plugin.dialogs.confirm({
      title: "Reset settings?",
      description: "Restore the built-in settings. No data is stored for this plugin.",
      confirm: "Reset",
      danger: true,
    })
    if (confirmed) props.reset()
  }

  function patchWindow(index: number, edge: 0 | 1, value: string) {
    update((next) => {
      next.windows = next.windows.map((window, itemIndex): WindowSpec => {
        if (itemIndex !== index) return window
        return edge === 0 ? [value, window[1]] : [window[0], value]
      })
    })
  }

  function addWindow() {
    update((next) => {
      const window: WindowSpec = ["", ""]
      next.windows = [...next.windows, window]
    })
  }

  function removeWindow(index: number) {
    update((next) => {
      next.windows = next.windows.filter((_, itemIndex) => itemIndex !== index)
    })
  }

  function patchModel(index: number, value: string) {
    update((next) => {
      next.models = next.models.map((model, itemIndex) => (itemIndex === index ? value : model))
    })
  }

  function addModel() {
    update((next) => {
      next.models = [...next.models, ""]
    })
  }

  function removeModel(index: number) {
    update((next) => {
      next.models = next.models.filter((_, itemIndex) => itemIndex !== index)
    })
  }

  return (
    <ui.SettingsLayout
      title="Peak Badge"
      description="Settings are stored on the server and shared by the TUI and Desktop. Changes apply live."
    >
      <ConnectionSection error={props.error} refresh={props.refresh} />
      <ui.SettingsSection title="General">
        <ui.SettingsRow
          id="peak-badge-enabled"
          title="Enabled"
          description="Show the badge. Off hides it and stops polling; the settings stay available."
        >
          <ui.Switch
            label="Enabled"
            hideLabel
            checked={props.settings().enabled}
            onChange={(enabled) =>
              update((next) => {
                next.enabled = enabled
              })
            }
          />
        </ui.SettingsRow>
      </ui.SettingsSection>
      <Show when={props.settings().enabled}>
        <>
      <PeakHoursSection
        settings={props.settings}
        update={update}
        patchWindow={patchWindow}
        addWindow={addWindow}
        removeWindow={removeWindow}
      />
      <ModelsSection
        settings={props.settings}
        update={update}
        patchModel={patchModel}
        addModel={addModel}
        removeModel={removeModel}
      />
      <BadgeSection settings={props.settings} update={update} />
      <RefreshSection settings={props.settings} update={update} />
      <AdvancedSection settings={props.settings} update={update} />
      <DebugSection
        debug={() => props.settings().debug}
        onToggle={(enabled) =>
          update((next) => {
            next.debug = enabled
          })
        }
        info={debugInfo}
        onClear={async () => {
          await debug.clear()
          setDebugInfo(await debug.info())
        }}
      />
      <ResetSection reset={reset} />
        </>
      </Show>
      <AboutSection />
    </ui.SettingsLayout>
  )
}

function ConnectionSection(props: { readonly error: Accessor<string | undefined>; readonly refresh: () => void }) {
  const ui = usePlugin().ui
  return (
    <Show when={props.error()}>
      {(message) => (
        <ui.SettingsSection title="Connection">
          <ui.SettingsRow title="Server unavailable" description={message()}>
            <ui.Button size="small" onClick={props.refresh}>
              Retry
            </ui.Button>
          </ui.SettingsRow>
        </ui.SettingsSection>
      )}
    </Show>
  )
}

function PeakHoursSection(props: {
  readonly settings: Accessor<PeakBadgeSettings>
  readonly update: UpdateSettings
  readonly patchWindow: (index: number, edge: 0 | 1, value: string) => void
  readonly addWindow: () => void
  readonly removeWindow: (index: number) => void
}) {
  const ui = usePlugin().ui
  return (
    <ui.SettingsSection title="Peak hours">
      <ui.SettingsRow
        id="peak-badge-windows"
        title="Peak windows (UTC)"
        description="Half-open; an end at or before the start wraps midnight. An empty list means no peak hours."
      >
        <div style={{ display: "grid", gap: "8px", width: "360px", "max-width": "100%" }}>
          <Index each={props.settings().windows}>
            {(window, index) => (
              <div style={{ display: "flex", gap: "6px", "align-items": "center" }}>
                <div style={{ width: "88px" }}>
                  <ui.TextInput
                    label={`Window ${index + 1} start`}
                    value={window()[0]}
                    invalid={!isHHMM(window()[0])}
                    onInput={(value) => props.patchWindow(index, 0, value)}
                  />
                </div>
                <span>to</span>
                <div style={{ width: "88px" }}>
                  <ui.TextInput
                    label={`Window ${index + 1} end`}
                    value={window()[1]}
                    invalid={!isHHMM(window()[1])}
                    onInput={(value) => props.patchWindow(index, 1, value)}
                  />
                </div>
                <ui.IconButton
                  icon="trash"
                  label={`Remove window ${index + 1}`}
                  onClick={() => props.removeWindow(index)}
                />
              </div>
            )}
          </Index>
          <div>
            <ui.Button size="small" icon="plus" onClick={props.addWindow}>
              Add window
            </ui.Button>
          </div>
        </div>
      </ui.SettingsRow>
      <ui.SettingsRow id="peak-badge-weekdays" title="Weekdays only" description="Weekends are always off-peak.">
        <ui.Switch
          label="Weekdays only"
          hideLabel
          checked={props.settings().weekdaysOnly}
          onChange={(checked) =>
            props.update((next) => {
              next.weekdaysOnly = checked
            })
          }
        />
      </ui.SettingsRow>
    </ui.SettingsSection>
  )
}

function ModelsSection(props: {
  readonly settings: Accessor<PeakBadgeSettings>
  readonly update: UpdateSettings
  readonly patchModel: (index: number, value: string) => void
  readonly addModel: () => void
  readonly removeModel: (index: number) => void
}) {
  const ui = usePlugin().ui
  return (
    <ui.SettingsSection title="Models">
      <ui.SettingsRow
        id="peak-badge-models"
        title="Models"
        description="One per row: provider/model, re:pattern, or a JSON object with id/pattern and optional windows/weekdaysOnly. Replaces the default list."
      >
        <div style={{ display: "grid", gap: "8px", width: "400px", "max-width": "100%" }}>
          <Index each={props.settings().models}>
            {(model, index) => (
              <div style={{ display: "flex", gap: "6px", "align-items": "center" }}>
                <div style={{ flex: "1 1 auto", "min-width": "160px", "max-width": "360px" }}>
                  <ui.TextInput
                    label={`Model ${index + 1}`}
                    value={model()}
                    invalid={!isValidModelLine(model())}
                    placeholder="provider/model or re:pattern"
                    onInput={(value) => props.patchModel(index, value)}
                  />
                </div>
                <ui.IconButton
                  icon="trash"
                  label={`Remove model ${index + 1}`}
                  onClick={() => props.removeModel(index)}
                />
              </div>
            )}
          </Index>
          <div>
            <ui.Button size="small" icon="plus" onClick={props.addModel}>
              Add model
            </ui.Button>
          </div>
        </div>
      </ui.SettingsRow>
      <ui.SettingsRow
        id="peak-badge-subagents"
        title="Include subagents"
        description="Running subagent sessions can make the parent badge peak."
      >
        <ui.Switch
          label="Include subagents"
          hideLabel
          checked={props.settings().subagents}
          onChange={(checked) =>
            props.update((next) => {
              next.subagents = checked
            })
          }
        />
      </ui.SettingsRow>
      <ui.SettingsRow
        id="peak-badge-always-show"
        title="Show unmatched models"
        description="Show the main model even when it does not match a tracked model, using the top-level windows."
      >
        <ui.Switch
          label="Show unmatched models"
          hideLabel
          checked={props.settings().alwaysShow}
          onChange={(checked) =>
            props.update((next) => {
              next.alwaysShow = checked
            })
          }
        />
      </ui.SettingsRow>
    </ui.SettingsSection>
  )
}

function BadgeSection(props: { readonly settings: Accessor<PeakBadgeSettings>; readonly update: UpdateSettings }) {
  const ui = usePlugin().ui
  return (
    <ui.SettingsSection title="Badge">
      <ui.SettingsRow id="peak-badge-label-peak" title="Peak label" description="Text shown when the model is in peak hours.">
        <div style={{ width: "200px" }}>
          <ui.TextInput
            label="Peak label"
            value={props.settings().labelPeak}
            onInput={(value) =>
              props.update((next) => {
                next.labelPeak = value
              })
            }
          />
        </div>
      </ui.SettingsRow>
      <ui.SettingsRow
        id="peak-badge-label-off"
        title="Off-peak label"
        description="Text shown when the model is outside peak hours."
      >
        <div style={{ width: "200px" }}>
          <ui.TextInput
            label="Off-peak label"
            value={props.settings().labelOffPeak}
            onInput={(value) =>
              props.update((next) => {
                next.labelOffPeak = value
              })
            }
          />
        </div>
      </ui.SettingsRow>
      <ui.SettingsRow
        id="peak-badge-show-model"
        title="Show model in badge"
        description="Append the detected provider/model to the badge."
      >
        <ui.Switch
          label="Show model in badge"
          hideLabel
          checked={props.settings().showModel}
          onChange={(checked) =>
            props.update((next) => {
              next.showModel = checked
            })
          }
        />
      </ui.SettingsRow>
      <ui.SettingsRow
        id="peak-badge-show-countdown"
        title="Show countdown in badge"
        description="Append the time until the next peak or off-peak change."
      >
        <ui.Switch
          label="Show countdown in badge"
          hideLabel
          checked={props.settings().showCountdown}
          onChange={(checked) =>
            props.update((next) => {
              next.showCountdown = checked
            })
          }
        />
      </ui.SettingsRow>
    </ui.SettingsSection>
  )
}

function RefreshSection(props: { readonly settings: Accessor<PeakBadgeSettings>; readonly update: UpdateSettings }) {
  const ui = usePlugin().ui
  return (
    <ui.SettingsSection title="Refresh">
      <ui.SettingsRow
        id="peak-badge-poll"
        title="Poll seconds"
        description="Seconds between recomputations; at least 1. Invalid values fall back to 10."
      >
        <div style={{ width: "100px" }}>
          <ui.TextInput
            label="Poll seconds"
            value={props.settings().pollSeconds}
            invalid={!isValidPollSeconds(props.settings().pollSeconds)}
            onInput={(value) =>
              props.update((next) => {
                next.pollSeconds = value
              })
            }
          />
        </div>
      </ui.SettingsRow>
    </ui.SettingsSection>
  )
}

function AdvancedSection(props: { readonly settings: Accessor<PeakBadgeSettings>; readonly update: UpdateSettings }) {
  const ui = usePlugin().ui
  return (
    <ui.SettingsSection title="Advanced">
      <ui.SettingsRow
        id="peak-badge-fake-time"
        title="Fake time"
        description="Fixed ISO timestamp for testing. Empty uses the real clock."
      >
        <div style={{ width: "280px", "max-width": "100%" }}>
          <ui.TextInput
            label="Fake time"
            value={props.settings().fakeTime}
            invalid={!isValidFakeTime(props.settings().fakeTime)}
            placeholder="2026-09-07T08:30:00Z"
            onInput={(value) =>
              props.update((next) => {
                next.fakeTime = value
              })
            }
          />
        </div>
      </ui.SettingsRow>
    </ui.SettingsSection>
  )
}

function ResetSection(props: { readonly reset: () => void }) {
  const ui = usePlugin().ui
  return (
    <ui.SettingsSection title="Reset">
      <ui.SettingsRow
        id="peak-badge-reset"
        title="Reset settings"
        description="Restore the built-in settings for both the TUI and Desktop."
      >
        <ui.Button size="small" onClick={props.reset}>
          Reset
        </ui.Button>
      </ui.SettingsRow>
    </ui.SettingsSection>
  )
}

function AboutSection() {
  const ui = usePlugin().ui
  return (
    <ui.SettingsSection title="About">
      <ui.SettingsRow
        id="peak-badge-version"
        title="Version"
        description="Installed Peak Badge plugin version."
      >
        <span>{`v${PLUGIN_VERSION}`}</span>
      </ui.SettingsRow>
    </ui.SettingsSection>
  )
}
