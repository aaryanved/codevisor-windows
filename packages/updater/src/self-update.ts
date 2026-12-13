import { randomUUID } from "node:crypto"
import { existsSync, mkdirSync, renameSync, rmSync } from "node:fs"
import { readdir, rm } from "node:fs/promises"
import { basename, dirname, join } from "node:path"
import { setTimeout as sleep } from "node:timers/promises"

export interface InstallFsOperations {
  readonly exists: (path: string) => boolean
  readonly makeDirectory: (path: string) => void
  readonly rename: (from: string, to: string) => void
  readonly removeRecursive: (path: string) => void
}

export const defaultInstallFsOperations: InstallFsOperations = {
  exists: existsSync,
  makeDirectory: (path) => mkdirSync(path, { recursive: true }),
  rename: renameSync,
  removeRecursive: (path) => rmSync(path, { recursive: true, force: true })
}

export const bundledNode = (root: string, platform: NodeJS.Platform = process.platform): string =>
  join(root, "bin", platform === "win32" ? "node.exe" : "node")

export const resolveInstallRoot = (entrypoint: string | undefined): string | undefined => {
  if (entrypoint === undefined || entrypoint.length === 0) {
    return undefined
  }
  const root = dirname(entrypoint)
  const marks = [join(root, "VERSION"), join(root, "main.js"), bundledNode(root)]
  return marks.every((mark) => existsSync(mark)) ? root : undefined
}

export type RestartPlan =
  | { readonly kind: "systemd"; readonly unit: string; readonly userManager: boolean }
  | { readonly kind: "handoff" }

export const planRestart = (env: NodeJS.ProcessEnv, effectiveUid: number): RestartPlan => {
  const invocationId = env.INVOCATION_ID ?? ""
  if (invocationId.length === 0) {
    return { kind: "handoff" }
  }
  return {
    kind: "systemd",
    unit: "codevisor-server.service",
    userManager: effectiveUid !== 0
  }
}

export const installRuntime = async (options: {
  readonly installRoot: string
  readonly extract: (destination: string) => Promise<void>
  readonly fs?: InstallFsOperations
  readonly platform?: NodeJS.Platform
}): Promise<void> => {
  const fs = options.fs ?? defaultInstallFsOperations
  const next = `${options.installRoot}.next`
  const platform = options.platform ?? process.platform
  const previous = previousRuntime(options.installRoot, platform)
  const rename = (from: string, to: string): Promise<void> =>
    platform === "win32" ? renameWhenFree(fs, from, to) : Promise.resolve(fs.rename(from, to))

  fs.removeRecursive(next)
  fs.makeDirectory(next)
  try {
    await extractComplete(fs, next, platform, options.extract)
  } catch (error) {
    fs.removeRecursive(next)
    throw error
  }

  fs.removeRecursive(previous)
  await rename(options.installRoot, previous)
  try {
    await rename(next, options.installRoot)
  } catch (error) {
    await rename(previous, options.installRoot)
    throw error
  }
  if (platform !== "win32") fs.removeRecursive(previous)
}

const previousRuntime = (installRoot: string, platform: NodeJS.Platform): string =>
  platform === "win32" ? `${installRoot}.previous-${randomUUID()}` : `${installRoot}.previous`

const RENAME_ATTEMPTS = 20
const RENAME_RETRY_MS = 250

const renameWhenFree = async (
  fs: InstallFsOperations,
  from: string,
  to: string,
  attempt = 1
): Promise<void> => {
  try {
    fs.rename(from, to)
  } catch (error) {
    if (attempt === RENAME_ATTEMPTS || !isBusy(error)) throw error
    await sleep(RENAME_RETRY_MS)
    await renameWhenFree(fs, from, to, attempt + 1)
  }
}

const isBusy = (error: unknown): boolean =>
  error instanceof Error &&
  "code" in error &&
  (error.code === "EPERM" || error.code === "EACCES" || error.code === "EBUSY")

const PREVIOUS_RUNTIME = /^\.previous-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/

export const removePreviousRuntimes = async (installRoot: string): Promise<void> => {
  const parent = dirname(installRoot)
  const name = basename(installRoot)
  const replaced = (await readdir(parent)).filter(
    (entry) => entry.startsWith(name) && PREVIOUS_RUNTIME.test(entry.slice(name.length))
  )
  await Promise.allSettled(
    replaced.map((entry) =>
      rm(join(parent, entry), { recursive: true, force: true, maxRetries: 10, retryDelay: 500 })
    )
  )
}

const extractComplete = async (
  fs: InstallFsOperations,
  destination: string,
  platform: NodeJS.Platform,
  extract: (destination: string) => Promise<void>
): Promise<void> => {
  await extract(destination)
  if (!fs.exists(join(destination, "main.js")) || !fs.exists(bundledNode(destination, platform))) {
    throw new Error(`Extracted runtime at ${destination} is incomplete`)
  }
}
