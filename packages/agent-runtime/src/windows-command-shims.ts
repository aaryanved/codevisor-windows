import { win32 } from "node:path"

import { locateWindowsExecutable, windowsVariable } from "./windows-executables.js"

export interface WindowsFiles {
  readonly isFile: (path: string) => boolean
  readonly read: (path: string) => string | undefined
}

export interface LaunchCommand {
  readonly command: string
  readonly args: ReadonlyArray<string>
  readonly options: { readonly windowsVerbatimArguments?: true }
}

export const isWindowsCommandFile = (path: string): boolean =>
  [".bat", ".cmd"].includes(win32.extname(path).toLowerCase())

export const windowsLaunchCommand = (
  command: string,
  args: ReadonlyArray<string>,
  env: NodeJS.ProcessEnv,
  files: WindowsFiles
): LaunchCommand => {
  if (!isWindowsCommandFile(command)) return { command, args, options: {} }
  const shim = npmShim(command, files)
  if (shim === undefined) return commandPromptLaunch(command, args, env)
  if (shim.nodeArgs === undefined) return { command: shim.target, args, options: {} }
  const besideShim = win32.join(win32.dirname(command), "node.exe")
  const node = files.isFile(besideShim)
    ? besideShim
    : locateWindowsExecutable("node.exe", env, files.isFile)
  return node === undefined
    ? commandPromptLaunch(command, args, env)
    : { command: node, args: [...shim.nodeArgs, shim.target, ...args], options: {} }
}

export const windowsShimTarget = (path: string, files: WindowsFiles): string =>
  isWindowsCommandFile(path) ? (npmShim(path, files)?.target ?? path) : path

interface NpmShim {
  readonly target: string
  readonly nodeArgs?: ReadonlyArray<string>
}

const shimHead =
  /^@ECHO off\r?\nGOTO start\r?\n:find_dp0\r?\nSET dp0=%~dp0\r?\nEXIT \/b\r?\n:start\r?\nSETLOCAL\r?\nCALL :find_dp0\r?\n/i
const programShim = /^"%dp0%\\([^"%\r\n]+\.(?:com|exe))"\s+%\*\s*$/i
const nodeShim =
  /^\s*IF EXIST "%dp0%\\node\.exe" \(\s+SET "_prog=%dp0%\\node\.exe"\s+\) ELSE \(\s+SET "_prog=node"\s+SET PATHEXT=%PATHEXT:;\.JS;=;%\s+\)\s+endLocal & goto #_undefined_# 2>NUL \|\| title %COMSPEC% & "%_prog%"([^"%\r\n]*)"%dp0%\\([^"%\r\n]+)" %\*\s*$/i

const npmShim = (path: string, files: WindowsFiles): NpmShim | undefined => {
  const text = files.read(path)
  const head = text === undefined ? null : shimHead.exec(text)
  if (text === undefined || head === null) return undefined
  const body = text.slice(head[0].length)
  const directory = win32.dirname(path)
  const program = programShim.exec(body)?.[1]
  if (program !== undefined) return { target: win32.join(directory, program) }
  const script = nodeShim.exec(body)
  if (script?.[2] === undefined) return undefined
  return {
    target: win32.join(directory, script[2]),
    nodeArgs: (script[1] ?? "").split(/\s+/).filter((argument) => argument.length > 0)
  }
}

export const commandPrompt = (env: NodeJS.ProcessEnv): string =>
  windowsVariable(env, "COMSPEC") ??
  win32.join(windowsVariable(env, "SYSTEMROOT") ?? "C:\\Windows", "System32", "cmd.exe")

const commandPromptLaunch = (
  command: string,
  args: ReadonlyArray<string>,
  env: NodeJS.ProcessEnv
): LaunchCommand => ({
  command: commandPrompt(env),
  args: ["/d", "/e:ON", "/v:OFF", "/c", `"${windowsCommandLine([command, ...args])}"`],
  options: { windowsVerbatimArguments: true }
})

export const windowsCommandLine = (parts: ReadonlyArray<string>): string =>
  parts.map(quoted).join(" ")

const quoted = (argument: string): string => {
  if (/[\0\r\n]/.test(argument)) {
    throw new Error("A Windows command file can't be given an argument with a line break")
  }
  const escaped = argument
    .replace(/(\\*)"/g, '$1$1""')
    .replace(/(\\+)$/, "$1$1")
    .replaceAll("%", "%%cd:~,%")
  return `"${escaped}"`
}
