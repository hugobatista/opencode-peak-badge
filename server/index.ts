import { Plugin } from "@opencode/plugin"
import { sanitizeSettings, settingsFromEnvelope, type PeakBadgeSettings } from "../gui/lib/settings"
import { PLUGIN_VERSION } from "../version"
import { PeakBadgeDebugRpc } from "./debug-rpc"
import { clearDebug, debugPath, debugSize, writeDebug } from "./debug"
import { PeakBadgeSettingsRpc } from "./rpc"

// The server stores the single shared settings object and exposes it over RPC.
// Keeping it here, in the server's plugin storage, lets the TUI and every
// desktop window read and write the same value and receive live updates.
export default Plugin.define({
  id: "peak-badge",
  async setup(ctx) {
    // Normalize the stored shape once: an older settings object used `debug`
    // for the badge's model display, which is now `showModel`.
    const stored = await ctx.storage.get("settings")
    let settings = sanitizeSettings(stored)
    if (stored !== undefined && JSON.stringify(stored) !== JSON.stringify(settings)) {
      await ctx.storage.set("settings", settings)
    }

    function debugLog(
      message: string,
      value?: Record<string, unknown>,
      enabled = settings.debug,
    ): void {
      if (!enabled) return
      let details: string | undefined
      if (value !== undefined) {
        try {
          details = JSON.stringify(value)
        } catch {
          details = "[unserializable details]"
        }
      }
      writeDebug("debug", message, details)
    }

    // The registration is needed to emit, but the handlers are built before it
    // exists. Calls cannot arrive until register resolves, so a late binding is
    // safe and avoids returning the settings without notifying other clients.
    let notify: ((settings: PeakBadgeSettings) => Promise<void>) | undefined

    const registration = await ctx.rpc.register(PeakBadgeSettingsRpc, {
      get: async () => ({ settings }),
      set: async (input) => {
        const saved = sanitizeSettings(settingsFromEnvelope(input))
        settings = saved
        await ctx.storage.set("settings", saved)
        await notify?.(saved)
        debugLog("settings saved", {
          models: saved.models.length,
          windows: saved.windows.length,
          showModel: saved.showModel,
          showCountdown: saved.showCountdown,
        })
        return { settings: saved }
      },
      reset: async () => {
        const debugWasEnabled = settings.debug
        await ctx.storage.remove("settings")
        const saved = sanitizeSettings(undefined)
        settings = saved
        await notify?.(saved)
        debugLog("settings reset", undefined, debugWasEnabled)
        return { settings: saved }
      },
      version: async () => ({ version: PLUGIN_VERSION }),
    })

    notify = (next) => registration.events.emit("updated", { settings: next })

    await ctx.rpc.register(PeakBadgeDebugRpc, {
      info: async () => ({ path: debugPath(), bytes: debugSize() }),
      write: async (input) => {
        const value = input as { level?: unknown; message?: unknown; details?: unknown }
        if (value.level === "debug" || value.level === "warn" || value.level === "error") {
          if (typeof value.message === "string") {
            writeDebug(value.level, value.message, typeof value.details === "string" ? value.details : undefined)
          }
        }
        return {}
      },
      clear: async () => {
        clearDebug()
        return {}
      },
    })
  },
})
