import { isPlainRecord } from "@codevisor/api"

import type { ShellRunner } from "./shell-env.js"

export interface RegistryValue {
  readonly value: string
  readonly expand: boolean
}

export type RegistryScope = Readonly<Record<string, RegistryValue>>

export interface RegistryEnvironment {
  readonly machine: RegistryScope
  readonly user: RegistryScope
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
  "function Read-EnvironmentKey($key) { $values = [ordered]@{}; if ($null -ne $key) { foreach ($name in $key.GetValueNames()) { $value = $key.GetValue($name, $null, 'DoNotExpandEnvironmentNames'); if ($value -is [string]) { $values[$name] = [ordered]@{ value = $value; expand = ($key.GetValueKind($name) -eq 'ExpandString') } } } }; $values }",
  "$machine = Read-EnvironmentKey ([Microsoft.Win32.Registry]::LocalMachine.OpenSubKey('SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Environment'))",
  "$user = Read-EnvironmentKey ([Microsoft.Win32.Registry]::CurrentUser.OpenSubKey('Environment'))",
  "[ordered]@{ machine = $machine; user = $user } | ConvertTo-Json -Compress -Depth 3"
].join("; ")

const parseRegistryEnvironment = (output: string): RegistryEnvironment => {
  const parsed: unknown = JSON.parse(output)
  if (!isPlainRecord(parsed)) return noRegistryEnvironment

  return { machine: registryScope(parsed.machine), user: registryScope(parsed.user) }
}

const registryScope = (scope: unknown): RegistryScope => {
  if (!isPlainRecord(scope)) return {}

  return Object.fromEntries(Object.entries(scope).filter(isRegistryEntry))
}

const isRegistryEntry = (entry: [string, unknown]): entry is [string, RegistryValue] =>
  isRegistryValue(entry[1])

const isRegistryValue = (value: unknown): value is RegistryValue =>
  isPlainRecord(value) && typeof value.value === "string" && typeof value.expand === "boolean"
