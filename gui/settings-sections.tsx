import type { SettingsActions } from "./settings-actions"
import type { ModelRowView, SettingsEditors, WindowRowView } from "./settings-editors"
import { formatBytes, type DebugInfo } from "./lib/format"
import {
  isHHMM,
  isValidFakeTime,
  isValidModelLine,
  isValidPollSeconds,
  type PeakBadgeSettings,
} from "./lib/settings"

export type SettingsPageModel = {
  readonly settings: PeakBadgeSettings
  readonly error: string | undefined
  readonly version: string | undefined
  readonly debugInfo: DebugInfo | undefined
  readonly editors: SettingsEditors
  readonly actions: SettingsActions
  readonly save: (next: PeakBadgeSettings) => void
}

type SwitchRowProps = {
  readonly id: string
  readonly title: string
  readonly description: string
  readonly label: string
  readonly checked: boolean
  readonly onChange: (checked: boolean) => void
}

type FieldRowProps = {
  readonly id: string
  readonly title: string
  readonly description: string
  readonly label: string
  readonly editor: Editor
  readonly w?: UiSize
  readonly maxW?: number
  readonly placeholder?: string
  readonly invalid?: boolean
}

function savePatch(
  model: SettingsPageModel,
  mutate: (next: PeakBadgeSettings) => void,
): void {
  const next = { ...model.settings }
  mutate(next)
  model.save(next)
}

function renderSwitchRow(props: SwitchRowProps): UiNode {
  return (
    <settingsRow id={props.id} title={props.title} description={props.description}>
      <switch
        label={props.label}
        checked={props.checked}
        onChange={(event) => {
          if (typeof event.checked === "boolean") props.onChange(event.checked)
        }}
      />
    </settingsRow>
  )
}

function renderFieldRow(props: FieldRowProps): UiNode {
  return (
    <settingsRow id={props.id} title={props.title} description={props.description}>
      <field
        label={props.label}
        editor={props.editor}
        w={props.w}
        maxW={props.maxW}
        placeholder={props.placeholder}
        invalid={props.invalid}
      />
    </settingsRow>
  )
}

function renderConnectionSection(model: SettingsPageModel): UiNode | null {
  if (!model.error) return null
  return (
    <settingsList title="Connection">
      <settingsRow id="peak-badge-connection" title="Server unavailable" description={model.error}>
        <button text="Retry" size="small" onPress={() => void model.actions.retry()} />
      </settingsRow>
    </settingsList>
  )
}

function renderGeneralSection(model: SettingsPageModel): UiNode {
  return (
    <settingsList title="General">
      {renderSwitchRow({
        id: "peak-badge-enabled",
        title: "Enabled",
        description: "Show the badge. Off hides it and stops polling; the settings stay available.",
        label: "Enabled",
        checked: model.settings.enabled,
        onChange: (checked) =>
          savePatch(model, (next) => {
            next.enabled = checked
          }),
      })}
    </settingsList>
  )
}

function renderWindowEditor(
  model: SettingsPageModel,
  row: WindowRowView,
  index: number,
): UiNode {
  const spec = model.settings.windows[index]
  return (
    <row key={row.key} gap={6} align="center">
      <field
        label={`Window ${index + 1} start`}
        w={88}
        editor={row.start}
        invalid={!isHHMM(spec?.[0] ?? "")}
      />
      <text size={13}>to</text>
      <field
        label={`Window ${index + 1} end`}
        w={88}
        editor={row.end}
        invalid={!isHHMM(spec?.[1] ?? "")}
      />
      <iconButton
        icon="trash"
        label={`Remove window ${index + 1}`}
        size="small"
        onPress={row.remove}
      />
    </row>
  )
}

function renderPeakHoursSection(model: SettingsPageModel): UiNode {
  return (
    <settingsList title="Peak hours">
      <settingsRow
        id="peak-badge-windows"
        title="Peak windows (UTC)"
        description="Half-open; an end at or before the start wraps midnight. An empty list means no peak hours."
      >
        <col w="full" maxW={360} gap={8}>
          {model.editors.windowRows().map((row, index) => renderWindowEditor(model, row, index))}
          <row>
            <button
              text="Add window"
              icon="plus"
              size="small"
              onPress={model.editors.addWindow}
            />
          </row>
        </col>
      </settingsRow>
      {renderSwitchRow({
        id: "peak-badge-weekdays",
        title: "Weekdays only",
        description: "Weekends are always off-peak.",
        label: "Weekdays only",
        checked: model.settings.weekdaysOnly,
        onChange: (checked) =>
          savePatch(model, (next) => {
            next.weekdaysOnly = checked
          }),
      })}
    </settingsList>
  )
}

function renderModelEditor(
  model: SettingsPageModel,
  row: ModelRowView,
  index: number,
): UiNode {
  return (
    <row key={row.key} gap={6} align="center">
      <field
        label={`Model ${index + 1}`}
        editor={row.field}
        invalid={!isValidModelLine(model.settings.models[index] ?? "")}
        placeholder="provider/model or re:pattern"
        grow={1}
        minW={160}
        maxW={360}
      />
      <iconButton
        icon="trash"
        label={`Remove model ${index + 1}`}
        size="small"
        onPress={row.remove}
      />
    </row>
  )
}

function renderModelFlagRows(model: SettingsPageModel): UiNode {
  return (
    <>
      {renderSwitchRow({
        id: "peak-badge-subagents",
        title: "Include subagents",
        description: "Running subagent sessions can make the parent badge peak.",
        label: "Include subagents",
        checked: model.settings.subagents,
        onChange: (checked) =>
          savePatch(model, (next) => {
            next.subagents = checked
          }),
      })}
      {renderSwitchRow({
        id: "peak-badge-always-show",
        title: "Show unmatched models",
        description:
          "Show the main model even when it does not match a tracked model, using the top-level windows.",
        label: "Show unmatched models",
        checked: model.settings.alwaysShow,
        onChange: (checked) =>
          savePatch(model, (next) => {
            next.alwaysShow = checked
          }),
      })}
    </>
  )
}

function renderModelsSection(model: SettingsPageModel): UiNode {
  return (
    <settingsList title="Models">
      <settingsRow
        id="peak-badge-models"
        title="Models"
        description="One per row: provider/model, re:pattern, or a JSON object with id/pattern and optional windows/weekdaysOnly. Replaces the default list."
      >
        <col w="full" maxW={400} gap={8}>
          {model.editors.modelRows().map((row, index) => renderModelEditor(model, row, index))}
          <row>
            <button text="Add model" icon="plus" size="small" onPress={model.editors.addModel} />
          </row>
        </col>
      </settingsRow>
      {renderModelFlagRows(model)}
    </settingsList>
  )
}

function renderBadgeLabelRows(model: SettingsPageModel): UiNode {
  return (
    <>
      {renderFieldRow({
        id: "peak-badge-label-peak",
        title: "Peak label",
        description: "Text shown when the model is in peak hours.",
        label: "Peak label",
        editor: model.editors.labelPeak,
        w: 200,
      })}
      {renderFieldRow({
        id: "peak-badge-label-off",
        title: "Off-peak label",
        description: "Text shown when the model is outside peak hours.",
        label: "Off-peak label",
        editor: model.editors.labelOffPeak,
        w: 200,
      })}
    </>
  )
}

function renderBadgeSwitchRows(model: SettingsPageModel): UiNode {
  return (
    <>
      {renderSwitchRow({
        id: "peak-badge-show-model",
        title: "Show model in badge",
        description: "Append the detected provider/model to the badge.",
        label: "Show model in badge",
        checked: model.settings.showModel,
        onChange: (checked) =>
          savePatch(model, (next) => {
            next.showModel = checked
          }),
      })}
      {renderSwitchRow({
        id: "peak-badge-show-countdown",
        title: "Show countdown in badge",
        description: "Append the time until the next peak or off-peak change.",
        label: "Show countdown in badge",
        checked: model.settings.showCountdown,
        onChange: (checked) =>
          savePatch(model, (next) => {
            next.showCountdown = checked
          }),
      })}
    </>
  )
}

function renderBadgeSection(model: SettingsPageModel): UiNode {
  return (
    <settingsList title="Badge">
      {renderBadgeLabelRows(model)}
      {renderBadgeSwitchRows(model)}
    </settingsList>
  )
}

function renderRefreshSection(model: SettingsPageModel): UiNode {
  return (
    <settingsList title="Refresh">
      {renderFieldRow({
        id: "peak-badge-poll",
        title: "Poll seconds",
        description: "Seconds between recomputations; at least 1. Invalid values fall back to 10.",
        label: "Poll seconds",
        editor: model.editors.pollSeconds,
        w: 100,
        invalid: !isValidPollSeconds(model.settings.pollSeconds),
      })}
    </settingsList>
  )
}

function renderAdvancedSection(model: SettingsPageModel): UiNode {
  return (
    <settingsList title="Advanced">
      {renderFieldRow({
        id: "peak-badge-fake-time",
        title: "Fake time",
        description: "Fixed ISO timestamp for testing. Empty uses the real clock.",
        label: "Fake time",
        editor: model.editors.fakeTime,
        w: 280,
        maxW: 280,
        invalid: !isValidFakeTime(model.settings.fakeTime),
        placeholder: "2026-09-07T08:30:00Z",
      })}
    </settingsList>
  )
}

function renderDebugPathRow(model: SettingsPageModel, info: DebugInfo | undefined): UiNode {
  return (
    <settingsRow
      id="peak-badge-debug-path"
      title="Log file"
      description={info ? `${info.path} · ${formatBytes(info.bytes)}` : "Loading…"}
    >
      <row gap={6}>
        <button
          text="Copy"
          size="small"
          variant="ghost"
          onPress={model.actions.copyDebugPath}
        />
        <button
          text="Reveal"
          size="small"
          variant="ghost"
          onPress={model.actions.revealDebugPath}
        />
      </row>
    </settingsRow>
  )
}

function renderDebugClearRow(model: SettingsPageModel): UiNode {
  return (
    <settingsRow
      id="peak-badge-debug-clear"
      title="Clear debug log"
      description="Remove the debug log and its rotated backup. The next debug line creates it again."
    >
      <button
        text="Clear"
        size="small"
        variant="danger"
        onPress={() => void model.actions.clearDebug()}
      />
    </settingsRow>
  )
}

function renderDebugSection(model: SettingsPageModel): UiNode {
  return (
    <settingsList title="Debug">
      {renderSwitchRow({
        id: "peak-badge-debug",
        title: "Debug logging",
        description:
          "Write [peak-badge] diagnostic lines to the log file on the server. The log never includes prompts, command output, tokens or credentials.",
        label: "Debug logging",
        checked: model.settings.debug,
        onChange: (checked) =>
          savePatch(model, (next) => {
            next.debug = checked
          }),
      })}
      {renderDebugPathRow(model, model.debugInfo)}
      {renderDebugClearRow(model)}
    </settingsList>
  )
}

function renderResetSection(model: SettingsPageModel): UiNode {
  return (
    <settingsList title="Reset">
      <settingsRow
        id="peak-badge-reset"
        title="Reset settings"
        description="Restore the built-in settings for both the TUI and Desktop."
      >
        <button
          text="Reset"
          size="small"
          variant="danger"
          onPress={() => void model.actions.resetWithConfirm()}
        />
      </settingsRow>
    </settingsList>
  )
}

function renderAboutSection(model: SettingsPageModel): UiNode {
  return (
    <settingsList title="About">
      <settingsRow
        id="peak-badge-version"
        title="Version"
        description="Installed Peak Badge plugin version."
      >
        <text size={13}>{model.version ? `v${model.version}` : "Loading…"}</text>
      </settingsRow>
    </settingsList>
  )
}

function renderEnabledSections(model: SettingsPageModel): UiNode {
  return (
    <>
      {renderPeakHoursSection(model)}
      {renderModelsSection(model)}
      {renderBadgeSection(model)}
      {renderRefreshSection(model)}
      {renderAdvancedSection(model)}
      {renderDebugSection(model)}
      {renderResetSection(model)}
    </>
  )
}

export function renderSettingsPage(model: SettingsPageModel): UiNode {
  return (
    <col w="full" gap={12}>
      {renderConnectionSection(model)}
      {renderGeneralSection(model)}
      {model.settings.enabled ? renderEnabledSections(model) : null}
      {renderAboutSection(model)}
    </col>
  )
}
