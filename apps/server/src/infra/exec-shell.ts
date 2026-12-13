import { spawn, type ChildProcessByStdio } from "node:child_process"
import { win32 } from "node:path"
import type { Readable } from "node:stream"

import { stopProcessTree } from "@codevisor/processes"
import { resolveDefaultShell } from "@codevisor/terminal"

export type ShellChild = ChildProcessByStdio<null, Readable, Readable>

export interface ShellArguments {
  readonly args: ReadonlyArray<string>
  readonly windowsVerbatimArguments?: boolean
}

export const commandShell = (env: NodeJS.ProcessEnv): string =>
  process.platform === "win32" ? resolveDefaultShell({}, env) : env.SHELL || "/bin/sh"

export const spawnInShell = (
  shell: string,
  command: string,
  options: { readonly cwd: string; readonly env: NodeJS.ProcessEnv }
): ShellChild => {
  const { args, ...argumentOptions } = shellArguments(shell, command)
  return spawn(shell, args, {
    ...options,
    ...argumentOptions,
    detached: process.platform !== "win32",
    windowsHide: true,
    stdio: ["ignore", "pipe", "pipe"]
  })
}

export const shellArguments = (shell: string, command: string): ShellArguments => {
  switch (win32.basename(shell).toLowerCase()) {
    case "pwsh.exe":
    case "powershell.exe":
      return {
        args: [
          "-NoLogo",
          "-NoProfile",
          "-NonInteractive",
          "-OutputFormat",
          "Text",
          "-Command",
          [powershellSetup, command, powershellResult].join("\n")
        ]
      }
    case "cmd.exe":
      return { args: ["/d", "/s", "/c", `"${command}"`], windowsVerbatimArguments: true }
    default:
      return { args: ["-lc", command] }
  }
}

const powershellSetup =
  "$ProgressPreference = 'SilentlyContinue'; [Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)"

const powershellResult = [
  "if (-not $?) {",
  "if ($LASTEXITCODE) { exit $LASTEXITCODE }",
  "if ($LASTEXITCODE -ne 0 -or $Error[0].FullyQualifiedErrorId -notlike 'NativeCommandError*') { exit 1 }",
  "}",
  "exit 0"
].join("\n")

export const stopShell = async (child: ShellChild): Promise<void> => {
  if (child.pid !== undefined && child.exitCode === null) {
    await stopProcessTree(child.pid).catch(() => child.kill())
  }
  child.stdout.destroy()
  child.stderr.destroy()
}
