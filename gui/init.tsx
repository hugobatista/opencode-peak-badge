import plugin from "@opencode/plugin"
import { createWindow } from "./window"

export default plugin.defineWindow((ctx) => {
  createWindow(ctx)
})
