/**
 * Package smoke check, run after `bun run build`.
 * Verifies every export resolves, the Psychoscript GUI folder ships, its
 * plugin.toml matches the package, the shared pure kernel stays pure, and no
 * legacy Vite/CJS GUI artifact is included.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs"
import { dirname, join, relative, resolve } from "node:path"

const root = join(import.meta.dir, "..")
const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as {
  version?: string
  files?: string[]
  exports?: Record<string, unknown>
  dependencies?: Record<string, string>
  devDependencies?: Record<string, string>
  peerDependencies?: Record<string, string>
  optionalDependencies?: Record<string, string>
}

function fail(message: string): never {
  console.error(`check:package FAIL ${message}`)
  process.exit(1)
}

function fileOf(entry: unknown): string | undefined {
  if (typeof entry === "string") return entry
  if (entry !== null && typeof entry === "object") {
    const record = entry as Record<string, unknown>
    for (const key of ["import", "default", "types"]) {
      const value = record[key]
      if (typeof value === "string") return value
    }
  }
  return undefined
}

for (const [name, entry] of Object.entries(pkg.exports ?? {})) {
  const file = fileOf(entry)
  if (file === undefined) fail(`export ${name} has no file`)
  if (!existsSync(join(root, file))) fail(`export ${name} points at missing ${file}`)
}

for (const file of [
  "dist/server.js",
  "dist/server.d.ts",
  "dist/tui.js",
  "dist/tui.d.ts",
]) {
  if (!existsSync(join(root, file))) fail(`missing ${file}`)
}

if (pkg.exports?.["./gui-experimental"] !== "./gui/plugin.toml") {
  fail(
    `./gui-experimental must point at ./gui/plugin.toml (got ${JSON.stringify(pkg.exports?.["./gui-experimental"])})`,
  )
}
if (!pkg.files?.includes("gui")) fail("files must include gui")
if (existsSync(join(root, "dist", "gui-experimental.cjs"))) {
  fail("legacy dist/gui-experimental.cjs must not be built or published")
}
if (existsSync(join(root, "vite.config.ts")) || existsSync(join(root, "tsconfig.gui.json"))) {
  fail("legacy Vite/tsconfig.gui files must be removed")
}

for (const file of ["plugin.toml", "init.tsx", "tsconfig.json"]) {
  if (!existsSync(join(root, "gui", file))) fail(`missing gui/${file}`)
}

const toml = readFileSync(join(root, "gui", "plugin.toml"), "utf8")
const field = (name: string) =>
  new RegExp(`^${name}\\s*=\\s*"([^"]*)"`, "m").exec(toml)?.[1]
const id = field("id")
const version = field("version")
const contract = field("contract")
const entry = field("entry")

if (id === undefined || !/^[a-z][a-z0-9-]{0,63}$/.test(id)) {
  fail(`invalid plugin.toml id: ${id}`)
}
if (version === undefined || version !== pkg.version) {
  fail(`plugin.toml version ${version ?? "missing"} must match package.json ${pkg.version}`)
}
if (contract === undefined || !/^\d+\.\d+$/.test(contract)) {
  fail(`invalid plugin.toml contract: ${contract}`)
}
if (entry === undefined || !existsSync(join(root, "gui", entry))) {
  fail(`plugin.toml entry is missing: ${entry}`)
}
if (!/^capabilities\s*=\s*\[[^\]]*"server-write"/m.test(toml)) {
  fail('plugin.toml must declare capabilities = ["server-write"] for Server.RpcAsync')
}

for (const deps of [pkg.dependencies, pkg.devDependencies, pkg.peerDependencies, pkg.optionalDependencies]) {
  for (const name of Object.keys(deps ?? {})) {
    if (
      name === "vite" ||
      name === "vite-plugin-solid" ||
      name === "@opencode/plugin/gui" ||
      name === "@happy-dom/global-registrator"
    ) {
      fail(`${name} is not part of the 2.6 Psychoscript GUI`)
    }
  }
}

const guiDir = join(root, "gui")
const allowedGuiImports = new Set(["@opencode/plugin", "@opencode/ui", "@rune/signal"])
const guiFiles: string[] = []

function walk(dir: string, out: string[]): void {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name.startsWith(".")) continue
    const full = join(dir, entry.name)
    if (entry.isDirectory()) walk(full, out)
    else if (entry.isFile()) out.push(full)
  }
}
walk(guiDir, guiFiles)

function specifiers(text: string): string[] {
  const out: string[] = []
  const patterns = [
    /\bfrom\s*["']([^"']+)["']/g,
    /^\s*import\s*["']([^"']+)["']/gm,
    /\bexport\s+\*\s+from\s*["']([^"']+)["']/g,
    /\brequire\s*\(\s*["']([^"']+)["']\s*\)/g,
    /\bimport\s*\(\s*["']([^"']+)["']\s*\)/g,
  ]
  for (const pattern of patterns) {
    for (const match of text.matchAll(pattern)) if (match[1]) out.push(match[1])
  }
  return out
}

const sharedDir = join(guiDir, "lib")
const sharedFiles: string[] = []

for (const full of guiFiles) {
  const rel = relative(root, full)
  if (!/\.(?:ts|tsx)$/.test(full) || full.endsWith(".d.ts")) continue // GUI scripts only
  const text = readFileSync(full, "utf8")
  if (full.startsWith(sharedDir)) sharedFiles.push(full)

  if (/@opencode\/plugin\/gui(?:\/vite)?/.test(text)) {
    fail(`legacy @opencode/plugin/gui import in ${rel}`)
  }
  if (/\bStore\.global\s*\(/.test(text)) {
    fail(`Store.global is not Psychoscript in ${rel}`)
  }
  if (/\bserver\s*:\s*["']\*["']|\ballServers\s*:\s*true\b/.test(text)) {
    fail(`GUI must not subscribe to or request every server (server: "*" / allServers); omit the filter (a server-delivered plugin is pinned to its origin) and filter event.serverId: ${rel}`)
  }
  if (/\b(?:document|window)\.(?:querySelector|querySelectorAll|getElementById|createElement|body|documentElement|addEventListener|dispatchEvent|location|history|requestAnimationFrame|getComputedStyle)\b/.test(text)) {
    fail(`DOM/browser API used inside the Psychoscript GUI: ${rel}`)
  }
  if (/\b(?:HTMLElement|MutationObserver|ResizeObserver|IntersectionObserver|PopStateEvent|WheelEvent)\b/.test(text)) {
    fail(`DOM/browser global used inside the Psychoscript GUI: ${rel}`)
  }
  if (/\b(?:process\.env|Bun\.)/.test(text)) {
    fail(`Node/Bun global used inside the Psychoscript GUI: ${rel}`)
  }
  if (/\b(?:fetch|XMLHttpRequest|WebSocket)\s*\(/.test(text)) {
    fail(`direct network global used inside the Psychoscript GUI: ${rel}`)
  }
  if (/\bPLUGIN_VERSION\b/.test(text)) {
    fail(`GUI must read the version through the version RPC, not PLUGIN_VERSION: ${rel}`)
  }
  for (const spec of specifiers(text)) {
    const clean = spec.split("?")[0] ?? spec
    if (spec.includes("?raw") || spec.includes("?inline") || clean.endsWith(".css")) {
      fail(`bundler asset import is not supported by Psychoscript: ${spec} in ${rel}`)
    }
    if (clean.startsWith(".")) {
      const target = resolve(dirname(full), clean)
      const inGui = !relative(guiDir, target).startsWith("..")
      if (!inGui) fail(`GUI import escapes the GUI folder: ${spec} in ${rel}`)
      continue
    }
    if (!allowedGuiImports.has(clean)) {
      fail(`GUI cannot import ${clean} in ${rel}`)
    }
  }
}

for (const full of sharedFiles) {
  const rel = relative(root, full)
  const text = readFileSync(full, "utf8")
  if (/\b(?:process\.env|Bun\.|document\.|window\.(?:location|history|addEventListener|dispatchEvent|requestAnimationFrame|getComputedStyle)|require\s*\()/.test(text)) {
    fail(`shared pure module references a host/browser global: ${rel}`)
  }
  for (const spec of specifiers(text)) {
    if (!spec.startsWith(".") && !spec.startsWith("#")) {
      fail(`shared pure module imports a non-local module: ${spec} in ${rel}`)
    }
    if (spec.startsWith(".")) {
      const target = resolve(dirname(full), spec)
      if (!target.startsWith(sharedDir)) {
        fail(`shared pure module import escapes gui/lib: ${spec} in ${rel}`)
      }
      if (!existsSync(target) && !existsSync(`${target}.ts`) && !existsSync(`${target}.tsx`)) {
        fail(`shared pure module import does not resolve: ${spec} in ${rel}`)
      }
    }
  }
}

if (sharedFiles.length === 0) fail("shared pure kernel is missing from gui/lib")

console.log(
  `check:package ok · ${Object.keys(pkg.exports ?? {}).length} exports · gui plugin.toml v${version} (contract ${contract}) · ${sharedFiles.length} shared pure module(s)`,
)
