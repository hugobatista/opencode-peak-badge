import { Rpc } from "@opencode/plugin/rpc"
import { settingsContract } from "../gui/lib/contracts"

/**
 * Host-bound binding of the pure settings contract. The server registers this
 * definition; the TUI binds the same pure contract locally in tui/rpc.ts.
 */
export const PeakBadgeSettingsRpc = Rpc.define(settingsContract)
