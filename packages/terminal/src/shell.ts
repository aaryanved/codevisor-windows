import { accessSync, constants } from "node:fs"
import { userInfo } from "node:os"
import { win32 } from "node:path"
import { fileURLToPath } from "node:url"

import type { TerminalManagerConfig } from "./types.js"

export const GHOSTTY_TERM = "xterm-ghostty"
export const PORTABLE_TERM = "xterm-256color"
export const BUNDLED_GHOSTTY_TERMINFO_DIRECTORY = fileURLToPath(
  new URL("../resources/terminfo", import.meta.url)
)

const executableExists = (path: string): boolean => {
  try {
    accessSync(path, constants.X_OK)
    return true
  } catch {
    return false
  }
}

/* v8 ignore start */
const userShellFromPasswd = (): string | undefined => {
  try {
    const shell = userInfo().shell
    return shell === null || shell === "" ? undefined : shell
  } catch {
    return undefined
  }
}
/* v8 ignore stop */

export const resolveDefaultShell = (
  config: TerminalManagerConfig,
  env: NodeJS.ProcessEnv
): string => {
  if (config.defaultShell !== undefined) return config.defaultShell

  const canExecute = config.executableExists ?? executableExists
  const platform = config.platform ?? process.platform
  if (platform === "win32") return resolveWindowsShell(env, canExecute)

  const candidates = [env.SHELL, (config.userShell ?? userShellFromPasswd)()]
  return firstExecutable(candidates, canExecute) ?? "/bin/sh"
}

export const resolveUserId = (config: TerminalManagerConfig): number | undefined =>
  config.userId ?? process.getuid?.()

export const resolveTerminalName = (platform: NodeJS.Platform): string =>
  platform === "darwin" ? GHOSTTY_TERM : PORTABLE_TERM

export const withDefaultLocale = (
  env: NodeJS.ProcessEnv,
  platform: NodeJS.Platform
): NodeJS.ProcessEnv =>
  platform !== "darwin" || env.LC_ALL || env.LC_CTYPE || env.LANG
    ? env
    : { ...env, LANG: "en_US.UTF-8" }

const firstExecutable = (
  candidates: ReadonlyArray<string | undefined>,
  canExecute: (path: string) => boolean
): string | undefined =>
  candidates.find(
    (candidate) => candidate !== undefined && candidate !== "" && canExecute(candidate)
  )

const resolveWindowsShell = (
  env: NodeJS.ProcessEnv,
  canExecute: (path: string) => boolean
): string => {
  const systemDirectory = win32.join(
    windowsVariable(env, "SystemRoot") ?? "C:\\Windows",
    "System32"
  )
  const programFiles = windowsVariable(env, "ProgramFiles") ?? "C:\\Program Files"
  const candidates = [
    env.SHELL,
    ...onWindowsPath(env, "pwsh.exe"),
    win32.join(programFiles, "PowerShell", "7", "pwsh.exe"),
    win32.join(systemDirectory, "WindowsPowerShell", "v1.0", "powershell.exe"),
    windowsVariable(env, "ComSpec")
  ]
  return firstExecutable(candidates, canExecute) ?? win32.join(systemDirectory, "cmd.exe")
}

const onWindowsPath = (env: NodeJS.ProcessEnv, name: string): ReadonlyArray<string> =>
  windowsVariables(env, "PATH")
    .flatMap((path) => path.split(";"))
    .map(unquoted)
    .filter((directory) => directory.length > 0)
    .map((directory) => win32.join(directory, name))

const unquoted = (directory: string): string => directory.replace(/^"(.*)"$/, "$1")

const windowsVariable = (env: NodeJS.ProcessEnv, name: string): string | undefined =>
  windowsVariables(env, name)[0]

const windowsVariables = (env: NodeJS.ProcessEnv, name: string): ReadonlyArray<string> =>
  Object.keys(env)
    .filter((key) => key.toUpperCase() === name.toUpperCase())
    .toSorted()
    .map((key) => env[key] ?? "")
    .filter((value) => value.length > 0)
