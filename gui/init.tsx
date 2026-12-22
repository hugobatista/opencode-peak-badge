import plugin from "@opencode/plugin"
import { createWindow } from "./window"

module.exports = plugin.defineWindow((ctx) => {
  createWindow(ctx)
})
