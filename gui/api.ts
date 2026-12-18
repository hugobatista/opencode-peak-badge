// Desktop GUI wrappers around the server RPCs. All host communication goes
// through Server.RpcAsync; the GUI never imports @opencode/client or Rpc.define.

import { debugContract, settingsContract } from "./lib/contracts"
import type { DebugInfo } from "./lib/format"
import { extractSettingsEnvelope, unwrapRpcResponse, type RpcResponseLike } from "./lib/rpc-wire"
import { settingsFromEnvelope, type PeakBadgeSettings } from "./lib/settings"

export function errorMessage(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause)
}

async function call<T>(
  Server: ServerService,
  rpcId: string,
  method: string,
  input: Record<string, unknown>,
  server: string | undefined,
): Promise<T> {
  const response = await Server.RpcAsync(rpcId, method, input, server ? { server } : undefined)
  return unwrapRpcResponse<T>(response as RpcResponseLike)
}

export async function fetchSettings(
  Server: ServerService,
  server: string | undefined,
): Promise<PeakBadgeSettings> {
  const output = await call<unknown>(Server, settingsContract.id, "get", {}, server)
  return settingsFromEnvelope(output)
}

export async function fetchVersion(Server: ServerService, server: string | undefined): Promise<string> {
  const output = await call<unknown>(Server, settingsContract.id, "version", {}, server)
  if (
    output !== null &&
    typeof output === "object" &&
    "version" in output &&
    typeof (output as { version?: unknown }).version === "string"
  ) {
    return (output as { version: string }).version
  }
  throw new Error("Invalid version response from the server")
}

export async function saveSettings(
  Server: ServerService,
  server: string | undefined,
  next: PeakBadgeSettings,
): Promise<PeakBadgeSettings> {
  const output = await call<unknown>(Server, settingsContract.id, "set", { settings: next }, server)
  return settingsFromEnvelope(output)
}

export async function resetSettings(
  Server: ServerService,
  server: string | undefined,
): Promise<PeakBadgeSettings> {
  const output = await call<unknown>(Server, settingsContract.id, "reset", {}, server)
  return settingsFromEnvelope(output)
}

export async function fetchDebugInfo(
  Server: ServerService,
  server: string | undefined,
): Promise<DebugInfo | undefined> {
  const output = await call<unknown>(Server, debugContract.id, "info", {}, server)
  if (output !== null && typeof output === "object") {
    const record = output as Record<string, unknown>
    if (typeof record.path === "string" && typeof record.bytes === "number") {
      return { path: record.path, bytes: record.bytes }
    }
  }
  return undefined
}

export async function clearDebugLog(Server: ServerService, server: string | undefined): Promise<void> {
  await call<unknown>(Server, debugContract.id, "clear", {}, server)
}

export function settingsFromEvent(event: unknown): PeakBadgeSettings | undefined {
  const envelope = extractSettingsEnvelope(event)
  return envelope === undefined ? undefined : settingsFromEnvelope(envelope)
}
