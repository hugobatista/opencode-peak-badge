// Pure helpers for unwrapping host RPC responses and event payloads. The
// Desktop GUI uses these so both `{ output }` and `{ data: { output } }`
// response shapes (and nested event payloads) are handled defensively and can
// be unit-tested without a running OpenCode host.

export type RpcResponseLike = {
  readonly ok?: boolean
  readonly status?: number
  readonly error?: string
  readonly json?: unknown
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
}

/** Unwraps the JSON payload of a successful `Server.RpcAsync` response. */
export function unwrapRpcResponse<T = unknown>(response: RpcResponseLike): T {
  if (response.ok === false) {
    throw new Error(response.error ?? `HTTP ${response.status ?? 0}`)
  }
  const json = response.json
  if (isRecord(json)) {
    if ("output" in json) return json.output as T
    if (isRecord(json.data) && "output" in json.data) return json.data.output as T
  }
  return json as T
}

/**
 * Finds the `{ settings }` envelope in an RPC event payload, unwrapping
 * defensive `data`/`output` wrappers some hosts use.
 */
export function extractSettingsEnvelope(value: unknown): unknown {
  let current: unknown = value
  for (let depth = 0; depth < 4; depth += 1) {
    if (!isRecord(current)) return undefined
    if ("settings" in current) return current
    if ("data" in current) {
      current = current.data
      continue
    }
    if ("output" in current) {
      current = current.output
      continue
    }
    return undefined
  }
  return undefined
}

export type IncomingSettingsDecision = "apply" | "ignore" | "defer"

/**
 * Decides what to do with an incoming settings event: ignore our own echo,
 * defer while a local edit is pending/in flight (so the caller can refresh
 * after the queue drains), or apply a remote change.
 */
export function decideIncomingSettings(
  incoming: unknown,
  local: unknown,
  busy: boolean,
): IncomingSettingsDecision {
  if (JSON.stringify(incoming) === JSON.stringify(local)) return "ignore"
  if (busy) return "defer"
  return "apply"
}
