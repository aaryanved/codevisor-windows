import { isPlainRecord } from "@codevisor/api"

import type { ShellRunner } from "./shell-env.js"

export interface RegistryEnvironment {
  readonly machine: Readonly<Record<string, string>>
  readonly user: Readonly<Record<string, string>>
}

export const readRegistryEnvironment = async (
  powerShell: string,
  env: NodeJS.ProcessEnv,
  runShell: ShellRunner,
  timeoutMs: number
): Promise<RegistryEnvironment> => {
  try {
    const output = await runShell(
      powerShell,
      ["-NoProfile", "-NonInteractive", "-Command", readEnvironmentScript],
      timeoutMs,
      env
    )
    return parseRegistryEnvironment(output)
  } catch {
    return noRegistryEnvironment
  }
}

const noRegistryEnvironment: RegistryEnvironment = { machine: {}, user: {} }

const readEnvironmentScript = [
  "$ErrorActionPreference = 'Stop'",
  "[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false",
  "function Read-EnvironmentKey($key) { $values = [ordered]@{}; if ($null -ne $key) { foreach ($name in $key.GetValueNames()) { $value = $key.GetValue($name, $null, 'DoNotExpandEnvironmentNames'); if ($value -is [string]) { $values[$name] = $value } } }; $values }",
  "$machine = Read-EnvironmentKey ([Microsoft.Win32.Registry]::LocalMachine.OpenSubKey('SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Environment'))",
  "$user = Read-EnvironmentKey ([Microsoft.Win32.Registry]::CurrentUser.OpenSubKey('Environment'))",
  "[ordered]@{ machine = $machine; user = $user } | ConvertTo-Json -Compress"
].join("; ")

const parseRegistryEnvironment = (output: string): RegistryEnvironment => {
  const parsed: unknown = JSON.parse(output)
  if (!isPlainRecord(parsed)) return noRegistryEnvironment

  return { machine: stringValues(parsed.machine), user: stringValues(parsed.user) }
}

const stringValues = (value: unknown): Readonly<Record<string, string>> => {
  if (!isPlainRecord(value)) return {}

  return Object.fromEntries(Object.entries(value).filter(isStringEntry))
}

const isStringEntry = (entry: [string, unknown]): entry is [string, string] =>
  typeof entry[1] === "string"
