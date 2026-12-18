// Build the npm entries that Bun can bundle directly:
//   dist/tui.js + dist/tui.d.ts      terminal UI
//   dist/server.js + dist/server.d.ts server identity part
// The Desktop GUI is a zero-build Psychoscript folder under gui/: gui/plugin.toml
// and gui/init.tsx ship as source and are not bundled here.
import solidPlugin from "@opentui/solid/bun-plugin"
import { writeFile } from "node:fs/promises"
import { join } from "node:path"

const js = await Bun.build({
  entrypoints: ["tui/index.tsx"],
  outdir: "dist",
  naming: "tui.js",
  target: "bun",
  format: "esm",
  sourcemap: "external",
  // Compiles JSX away via babel-preset-solid. Without this, bun emits a
  // jsx-dev-runtime import that has no runtime behind it inside node_modules.
  plugins: [solidPlugin],
  external: [
    "@opencode/plugin",
    "@opencode/plugin/rpc",
    "@opencode/plugin/tui",
    "@opencode/plugin/tui/context",
    "@opencode/theme",
    "@opentui/core",
    "@opentui/solid",
    "solid-js",
  ],
})

for (const log of js.logs) {
  if (log.level === "error") {
    console.error(log.message)
    process.exit(1)
  }
}
if (!js.success) {
  console.error("bun build failed for the TUI entry")
  process.exit(1)
}

const server = await Bun.build({
  entrypoints: ["server/index.ts"],
  outdir: "dist",
  naming: "server.js",
  target: "node",
  format: "esm",
  sourcemap: "external",
  external: ["@opencode/plugin", "@opencode/plugin/rpc"],
})

for (const log of server.logs) {
  if (log.level === "error") {
    console.error(log.message)
    process.exit(1)
  }
}
if (!server.success) {
  console.error("bun build failed for the server entry")
  process.exit(1)
}

const tsc = join(import.meta.dir, "..", "node_modules", "typescript", "lib", "tsc.js")
const proc = Bun.spawnSync([process.execPath, tsc, "-p", "tsconfig.build.json"], {
  stdio: ["ignore", "inherit", "inherit"],
})
if (proc.exitCode !== 0) {
  console.error("tsc declarations failed")
  process.exit(1)
}

// tsc emits declarations under dist/server, dist/tui, dist/gui/lib and
// dist/version.d.ts because the shared pure kernel lives outside server/ and
// tui/. Keep the public entry declarations at the existing export paths.
await writeFile(join("dist", "server.d.ts"), 'export { default } from "./server/index"\n')
await writeFile(join("dist", "tui.d.ts"), 'export { default, __test } from "./tui/index"\n')

console.log("built dist/tui.js, dist/server.js, dist/tui.d.ts, dist/server.d.ts")
