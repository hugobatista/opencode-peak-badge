import { Rpc } from "@opencode/plugin/rpc"
import { debugContract } from "../gui/lib/contracts"

/**
 * Host-bound binding of the pure debug contract. The server registers this
 * definition; the TUI binds the same pure contract locally in tui/rpc.ts.
 */
export const PeakBadgeDebugRpc = Rpc.define(debugContract)
