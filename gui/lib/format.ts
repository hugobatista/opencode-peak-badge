// Pure formatting and data types shared by the TUI and Desktop GUI. Keep this
// module free of host, Node, Bun and DOM globals: the Psychoscript GUI imports
// it directly.

export type DebugInfo = {
  readonly path: string
  readonly bytes: number
}

/** Human-readable size used by every plugin's Debug section. */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B"
  if (bytes < 1024) return `${Math.round(bytes)} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}
