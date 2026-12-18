import type { WindowSpec } from "./lib/core"
import type { PeakBadgeSettings } from "./lib/settings"

export type BoundField = {
  readonly editor: Editor
  setValue(text: string): void
  dispose(): void
}

export type WindowRowView = {
  readonly key: string
  readonly start: Editor
  readonly end: Editor
  remove(): void
}

export type ModelRowView = {
  readonly key: string
  readonly field: Editor
  remove(): void
}

export type SettingsEditors = {
  readonly labelPeak: Editor
  readonly labelOffPeak: Editor
  readonly pollSeconds: Editor
  readonly fakeTime: Editor
  windowRows(): readonly WindowRowView[]
  modelRows(): readonly ModelRowView[]
  addWindow(): void
  addModel(): void
  version(): string
  sync(next: PeakBadgeSettings): void
  dispose(): void
}

type WindowRow = { readonly key: string; start: BoundField; end: BoundField }
type ModelRow = { readonly key: string; field: BoundField }
type TextSettingKey = "labelPeak" | "labelOffPeak" | "pollSeconds" | "fakeTime"

type EditorsRuntime = {
  readonly ctx: WindowContext
  readonly getSettings: () => PeakBadgeSettings
  readonly save: (next: PeakBadgeSettings) => void
  labelPeak: BoundField
  labelOffPeak: BoundField
  pollSeconds: BoundField
  fakeTime: BoundField
  windowRows: WindowRow[]
  modelRows: ModelRow[]
  nextWindowKey: number
  nextModelKey: number
  disposed: boolean
}

function bindField(
  ctx: WindowContext,
  initial: string,
  onInput: (text: string) => void,
): BoundField {
  const editor = ctx.CreateEditor(initial)
  let value = initial
  const connection = editor.Changed.Connect((text) => {
    if (text === value) return
    value = text
    onInput(text)
  })
  return {
    editor,
    setValue(text: string) {
      if (text === value && editor.Text() === text) return
      value = text
      if (editor.Text() !== text) editor.SetText(text)
    },
    dispose() {
      connection.Disconnect()
    },
  }
}

function updateSettings(
  runtime: EditorsRuntime,
  mutate: (next: PeakBadgeSettings) => void,
): void {
  const next = { ...runtime.getSettings() }
  mutate(next)
  runtime.save(next)
}

function createFixedField(runtime: EditorsRuntime, key: TextSettingKey): BoundField {
  return bindField(runtime.ctx, runtime.getSettings()[key], (value) => {
    updateSettings(runtime, (next) => {
      next[key] = value
    })
  })
}

function createEditorRuntime(
  ctx: WindowContext,
  getSettings: () => PeakBadgeSettings,
  save: (next: PeakBadgeSettings) => void,
): EditorsRuntime {
  const runtime = {
    ctx,
    getSettings,
    save,
    windowRows: [],
    modelRows: [],
    nextWindowKey: 0,
    nextModelKey: 0,
    disposed: false,
  } as unknown as EditorsRuntime
  runtime.labelPeak = createFixedField(runtime, "labelPeak")
  runtime.labelOffPeak = createFixedField(runtime, "labelOffPeak")
  runtime.pollSeconds = createFixedField(runtime, "pollSeconds")
  runtime.fakeTime = createFixedField(runtime, "fakeTime")
  return runtime
}

function patchWindow(runtime: EditorsRuntime, row: WindowRow, edge: 0 | 1, value: string): void {
  const index = runtime.windowRows.indexOf(row)
  if (index < 0) return
  updateSettings(runtime, (next) => {
    next.windows = next.windows.map((item, itemIndex): WindowSpec =>
      itemIndex !== index ? item : edge === 0 ? [value, item[1]] : [item[0], value],
    )
  })
}

function createWindowRow(runtime: EditorsRuntime, spec: WindowSpec): WindowRow {
  const row = { key: `window-${runtime.nextWindowKey++}` } as WindowRow
  row.start = bindField(runtime.ctx, spec[0], (value) => patchWindow(runtime, row, 0, value))
  row.end = bindField(runtime.ctx, spec[1], (value) => patchWindow(runtime, row, 1, value))
  return row
}

function addWindow(runtime: EditorsRuntime): void {
  updateSettings(runtime, (next) => {
    next.windows = [...next.windows, ["", ""]]
  })
}

function removeWindowRow(runtime: EditorsRuntime, row: WindowRow): void {
  const index = runtime.windowRows.indexOf(row)
  if (index < 0) return
  updateSettings(runtime, (next) => {
    next.windows = next.windows.filter((_, itemIndex) => itemIndex !== index)
  })
}

function syncWindowRows(runtime: EditorsRuntime, windows: readonly WindowSpec[]): void {
  while (runtime.windowRows.length > windows.length) {
    const row = runtime.windowRows.pop()
    row?.start.dispose()
    row?.end.dispose()
  }
  while (runtime.windowRows.length < windows.length) {
    runtime.windowRows.push(createWindowRow(runtime, windows[runtime.windowRows.length] ?? ["", ""]))
  }
  for (let index = 0; index < runtime.windowRows.length; index += 1) {
    const row = runtime.windowRows[index]!
    const spec = windows[index] ?? ["", ""]
    row.start.setValue(spec[0])
    row.end.setValue(spec[1])
  }
}

function patchModel(runtime: EditorsRuntime, row: ModelRow, value: string): void {
  const index = runtime.modelRows.indexOf(row)
  if (index < 0) return
  updateSettings(runtime, (next) => {
    next.models = next.models.map((item, itemIndex) => (itemIndex === index ? value : item))
  })
}

function createModelRow(runtime: EditorsRuntime, initialValue: string): ModelRow {
  const row = { key: `model-${runtime.nextModelKey++}` } as ModelRow
  row.field = bindField(runtime.ctx, initialValue, (value) => patchModel(runtime, row, value))
  return row
}

function addModel(runtime: EditorsRuntime): void {
  updateSettings(runtime, (next) => {
    next.models = [...next.models, ""]
  })
}

function removeModelRow(runtime: EditorsRuntime, row: ModelRow): void {
  const index = runtime.modelRows.indexOf(row)
  if (index < 0) return
  updateSettings(runtime, (next) => {
    next.models = next.models.filter((_, itemIndex) => itemIndex !== index)
  })
}

function syncModelRows(runtime: EditorsRuntime, models: readonly string[]): void {
  while (runtime.modelRows.length > models.length) {
    runtime.modelRows.pop()?.field.dispose()
  }
  while (runtime.modelRows.length < models.length) {
    runtime.modelRows.push(createModelRow(runtime, models[runtime.modelRows.length] ?? ""))
  }
  for (let index = 0; index < runtime.modelRows.length; index += 1) {
    runtime.modelRows[index]!.field.setValue(models[index] ?? "")
  }
}

function syncEditors(runtime: EditorsRuntime, next: PeakBadgeSettings): void {
  runtime.labelPeak.setValue(next.labelPeak)
  runtime.labelOffPeak.setValue(next.labelOffPeak)
  runtime.pollSeconds.setValue(next.pollSeconds)
  runtime.fakeTime.setValue(next.fakeTime)
  syncWindowRows(runtime, next.windows)
  syncModelRows(runtime, next.models)
}

function windowViews(runtime: EditorsRuntime): readonly WindowRowView[] {
  return runtime.windowRows.map((row): WindowRowView => ({
    key: row.key,
    start: row.start.editor,
    end: row.end.editor,
    remove: () => removeWindowRow(runtime, row),
  }))
}

function modelViews(runtime: EditorsRuntime): readonly ModelRowView[] {
  return runtime.modelRows.map((row): ModelRowView => ({
    key: row.key,
    field: row.field.editor,
    remove: () => removeModelRow(runtime, row),
  }))
}

function editorsVersion(runtime: EditorsRuntime): string {
  const versions = [
    runtime.labelPeak.editor.Version(),
    runtime.labelOffPeak.editor.Version(),
    runtime.pollSeconds.editor.Version(),
    runtime.fakeTime.editor.Version(),
  ]
  for (const row of runtime.windowRows) {
    versions.push(row.start.editor.Version(), row.end.editor.Version())
  }
  for (const row of runtime.modelRows) versions.push(row.field.editor.Version())
  return versions.join(",")
}

function disposeEditors(runtime: EditorsRuntime): void {
  if (runtime.disposed) return
  runtime.disposed = true
  runtime.labelPeak.dispose()
  runtime.labelOffPeak.dispose()
  runtime.pollSeconds.dispose()
  runtime.fakeTime.dispose()
  for (const row of runtime.windowRows) {
    row.start.dispose()
    row.end.dispose()
  }
  runtime.windowRows = []
  for (const row of runtime.modelRows) row.field.dispose()
  runtime.modelRows = []
}

export function createSettingsEditors(
  ctx: WindowContext,
  getSettings: () => PeakBadgeSettings,
  save: (next: PeakBadgeSettings) => void,
): SettingsEditors {
  const runtime = createEditorRuntime(ctx, getSettings, save)
  syncEditors(runtime, getSettings())
  return {
    labelPeak: runtime.labelPeak.editor,
    labelOffPeak: runtime.labelOffPeak.editor,
    pollSeconds: runtime.pollSeconds.editor,
    fakeTime: runtime.fakeTime.editor,
    windowRows: () => windowViews(runtime),
    modelRows: () => modelViews(runtime),
    addWindow: () => addWindow(runtime),
    addModel: () => addModel(runtime),
    version: () => editorsVersion(runtime),
    sync: (next) => syncEditors(runtime, next),
    dispose: () => disposeEditors(runtime),
  }
}
