/**
 * Turn a thrown value or RPC rejection into a readable string.
 *
 * OpenCode 2.6 promise RPC methods reject with plain `{ type, message, data? }`
 * objects rather than `Error` instances, so `String(cause)` alone displays
 * `[object Object]`.
 */
export function errorMessage(cause: unknown): string {
  if (cause instanceof Error && cause.message !== "") return cause.message
  if (cause !== null && typeof cause === "object" && "message" in cause) {
    const message = (cause as { message?: unknown }).message
    if (message !== undefined && message !== null) {
      const text = String(message)
      if (text !== "") return text
    }
  }
  return String(cause)
}
