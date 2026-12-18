import { Rpc } from "@opencode/plugin/rpc"
import { debugContract, settingsContract } from "../gui/lib/contracts"

/**
 * The TUI binds the pure contracts locally so it never imports server code.
 * The Desktop GUI imports the same pure contracts from gui/lib/contracts.ts
 * and calls the server through `Server.RpcAsync`.
 */
export const PeakBadgeSettingsRpc = Rpc.define(settingsContract)
export const PeakBadgeDebugRpc = Rpc.define(debugContract)
