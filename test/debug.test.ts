import { expect, test } from "bun:test"
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { clearDebug, debugPath, debugSize, writeDebug } from "../server/debug"

test("the debug path follows the per-OS state directory", () => {
  expect(debugPath({ XDG_STATE_HOME: "/state" }, "linux")).toBe(join("/state", "opencode", "peak-badge", "debug.log"))
  expect(debugPath({ HOME: "/home/test" }, "darwin")).toBe(
    join("/home/test", "Library", "Application Support", "opencode", "peak-badge", "debug.log"),
  )
  expect(debugPath({ LOCALAPPDATA: "C:\\Data" }, "win32")).toBe(
    join("C:\\Data", "opencode", "peak-badge", "debug.log"),
  )
})

test("writes, rotates and clears both the active log and its backup", () => {
  const root = mkdtempSync(join(tmpdir(), "peak-badge-debug-"))
  const previous = process.env.XDG_STATE_HOME
  process.env.XDG_STATE_HOME = root
  try {
    clearDebug()
    writeDebug("debug", "hello\nworld", '{"ok":true}')
    const active = debugPath()
    const rotated = `${active}.1`
    expect(readFileSync(active, "utf8")).toContain("[peak-badge] debug hello world {\"ok\":true}\n")
    expect(readFileSync(active, "utf8")).not.toContain("hello\nworld")
    expect(debugSize()).toBe(statSync(active).size)

    const chunk = "x".repeat(1_900)
    for (let index = 0; index < 600; index += 1) writeDebug("debug", chunk)
    expect(existsSync(rotated)).toBe(true)
    expect(statSync(active).size).toBeLessThanOrEqual(1_048_576)
    expect(debugSize()).toBe(statSync(active).size)

    clearDebug()
    expect(existsSync(active)).toBe(false)
    expect(existsSync(rotated)).toBe(false)
    expect(debugSize()).toBe(0)
  } finally {
    clearDebug()
    if (previous === undefined) delete process.env.XDG_STATE_HOME
    else process.env.XDG_STATE_HOME = previous
    rmSync(root, { recursive: true, force: true })
  }
})
