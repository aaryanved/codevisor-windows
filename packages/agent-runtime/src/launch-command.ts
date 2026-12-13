import { readFileSync, realpathSync } from "node:fs"

import { isFile } from "./executable-locator.js"
import {
  isWindowsCommandFile,
  windowsLaunchCommand,
  windowsShimTarget,
  type LaunchCommand,
  type WindowsFiles
} from "./windows-command-shims.js"

export { commandPrompt, windowsCommandLine, type LaunchCommand } from "./windows-command-shims.js"

export const launchCommand = (
  command: string,
  args: ReadonlyArray<string>,
  env: NodeJS.ProcessEnv
): LaunchCommand =>
  process.platform === "win32"
    ? windowsLaunchCommand(command, args, env, files)
    : { command, args, options: {} }

export const launchTarget = (path: string): string =>
  process.platform === "win32" ? windowsShimTarget(path, files) : path

export const installedPath = (path: string): string => realpathSync(launchTarget(path))

export const needsCommandPrompt = (path: string): boolean =>
  process.platform === "win32" && isWindowsCommandFile(launchTarget(path))

const files: WindowsFiles = {
  isFile,
  read: (path) => {
    try {
      return readFileSync(path, "utf8")
    } catch {
      return undefined
    }
  }
}
