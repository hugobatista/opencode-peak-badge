// Polling scheduler for the Desktop badge. Wraps task.delay/task.cancel so
// the window wiring only asks to refresh or reschedule.

import { currentNow } from "./lib/core"
import { resolveSettings, type PeakBadgeSettings } from "./lib/settings"

export type PollerDeps = {
  readonly getSettings: () => PeakBadgeSettings
  readonly now: () => number
  readonly fire: () => void
}

export type Poller = {
  tick(): number
  refresh(): void
  schedule(): void
  dispose(): void
}

export function createPoller(deps: PollerDeps): Poller {
  let currentTick = 0
  let timer: TaskHandle | undefined
  let disposed = false

  function cancel(): void {
    if (timer === undefined) return
    task.cancel(timer)
    timer = undefined
  }

  function refresh(): void {
    const fakeTime = resolveSettings(deps.getSettings()).fakeTime
    currentTick = currentNow(fakeTime, new Date(deps.now())).getTime()
  }

  function schedule(): void {
    cancel()
    if (disposed) return
    const current = resolveSettings(deps.getSettings())
    if (!current.enabled) return
    timer = task.delay(current.pollSeconds, () => {
      timer = undefined
      if (disposed) return
      if (!resolveSettings(deps.getSettings()).enabled) return
      refresh()
      deps.fire()
      schedule()
    })
  }

  refresh()

  return {
    tick: () => currentTick,
    refresh,
    schedule,
    dispose() {
      disposed = true
      cancel()
    },
  }
}
