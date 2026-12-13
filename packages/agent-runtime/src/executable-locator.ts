import { accessSync, constants, statSync } from "node:fs"

import type { HarnessDefinition, ProviderEnvironment } from "./types.js"
import { locateWindowsExecutable, locateWindowsExecutables } from "./windows-executables.js"

export const locateExecutableOnPath = (
  name: string,
  env: NodeJS.ProcessEnv
): string | undefined => {
  if (process.platform === "win32") return locateWindowsExecutable(name, env, isFile)
  if (name.startsWith("/") || name.startsWith("~/")) {
    if (name.startsWith("~/") && env.HOME === undefined) {
      return undefined
    }
    const candidate = name.startsWith("~/") ? `${env.HOME}${name.slice(1)}` : name
    try {
      accessSync(candidate, constants.X_OK)
      return candidate
    } catch {
      return undefined
    }
  }
  const path = env.PATH ?? ""
  for (const directory of path.split(":")) {
    const candidate = `${directory}/${name}`
    try {
      accessSync(candidate, constants.X_OK)
      return candidate
    } catch {
      continue
    }
  }
  return undefined
}

export const locateExecutablesOnWindows = (
  name: string,
  env: NodeJS.ProcessEnv
): ReadonlyArray<string> => locateWindowsExecutables(name, env, isFile)

export const isFile = (path: string): boolean => {
  try {
    return statSync(path).isFile()
  } catch {
    return false
  }
}

export const locateHarnessBinary = (
  definition: HarnessDefinition,
  environment: ProviderEnvironment
): string | undefined => {
  for (const candidate of [...definition.detectBinaries, ...(definition.fallbackPaths ?? [])]) {
    const located = environment.locateExecutable(candidate, environment.env)
    if (located !== undefined) return located
  }
  return undefined
}
