import { Plugin } from "@opencode/plugin"
import { PeakBadgeSettingsRpc } from "./rpc"
import { sanitizeSettings, settingsFromEnvelope, type PeakBadgeSettings } from "./settings"

// The server stores the single shared settings object and exposes it over RPC.
// Keeping it here, in the server's plugin storage, lets the TUI and every
// desktop window read and write the same value and receive live updates.
export default Plugin.define({
  id: "peak-badge",
  async setup(ctx) {
    // The registration is needed to emit, but the handlers are built before it
    // exists. Calls cannot arrive until register resolves, so a late binding is
    // safe and avoids returning the settings without notifying other clients.
    let notify: ((settings: PeakBadgeSettings) => Promise<void>) | undefined

    const registration = await ctx.rpc.register(PeakBadgeSettingsRpc, {
      get: async () => ({ settings: sanitizeSettings(await ctx.storage.get("settings")) }),
      set: async (input) => {
        const settings = sanitizeSettings(settingsFromEnvelope(input))
        await ctx.storage.set("settings", settings)
        await notify?.(settings)
        return { settings }
      },
      reset: async () => {
        await ctx.storage.remove("settings")
        const settings = sanitizeSettings(undefined)
        await notify?.(settings)
        return { settings }
      },
    })

    notify = (settings) => registration.events.emit("updated", { settings })
  },
})
