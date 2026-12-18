import pkg from "./package.json"

/** The installed package version, inlined by the Bun builds. */
export const PLUGIN_VERSION: string = pkg.version
