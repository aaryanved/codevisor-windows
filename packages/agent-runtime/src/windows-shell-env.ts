import { win32 } from "node:path"

import type { ShellRunner } from "./shell-env.js"
import {
  readRegistryEnvironment,
  type RegistryEnvironment,
  type RegistryScope,
  type RegistryValue
} from "./windows-registry-env.js"

export const resolveWindowsShellEnv = async (
  base: NodeJS.ProcessEnv,
  runShell: ShellRunner,
  timeoutMs: number
): Promise<NodeJS.ProcessEnv> => {
  const variables = variablesOf(base)
  const registry = await readRegistryEnvironment(powerShellIn(variables), base, runShell, timeoutMs)
  const registryPath = applyRegistry(variables, registry)
  const path = mergedWindowsPath([registryPath, inheritedPath(base)])
  return { ...environmentOf(variables), PATH: path }
}

interface Variable {
  readonly name: string
  readonly value: string
}

type Variables = Map<string, Variable>

const logonVariables = new Set(["USERNAME"])
const literalRank = 0
const expandingRank = 1
const pathRank = 2
const variableReference = /%([^%]+)%/g

const variablesOf = (env: NodeJS.ProcessEnv): Variables => {
  const variables: Variables = new Map()
  for (const name of Object.keys(env).toSorted()) {
    const value = env[name]
    const key = name.toUpperCase()
    if (value !== undefined && !variables.has(key)) variables.set(key, { name, value })
  }
  return variables
}

const powerShellIn = (variables: Variables): string => {
  const systemRoot = variables.get("SYSTEMROOT")?.value || "C:\\Windows"
  return win32.join(systemRoot, "System32", "WindowsPowerShell", "v1.0", "powershell.exe")
}

const applyRegistry = (
  variables: Variables,
  registry: RegistryEnvironment
): ReadonlyArray<string> =>
  [registry.machine, registry.user].flatMap((scope) => applyScope(variables, scope))

const applyScope = (variables: Variables, scope: RegistryScope): ReadonlyArray<string> => {
  const path: string[] = []
  for (const [name, entry] of inApplicationOrder(scope)) {
    const value = valueOf(entry, variables)
    if (isPathName(name)) {
      path.push(...splitWindowsPath(value))
    } else {
      variables.set(name.toUpperCase(), { name, value })
    }
  }
  return path
}

const inApplicationOrder = (
  scope: RegistryScope
): ReadonlyArray<readonly [string, RegistryValue]> =>
  Object.entries(scope)
    .filter(([name]) => !logonVariables.has(name.toUpperCase()))
    .toSorted((first, second) => applicationRank(first) - applicationRank(second))

const applicationRank = ([name, entry]: readonly [string, RegistryValue]): number => {
  if (isPathName(name)) return pathRank
  return entry.expand ? expandingRank : literalRank
}

const valueOf = (entry: RegistryValue, variables: Variables): string => {
  if (!entry.expand) return entry.value

  return expandReferences(entry.value, variables)
}

const expandReferences = (value: string, variables: Variables): string =>
  value.replace(
    variableReference,
    (reference, name: string) => variables.get(name.toUpperCase())?.value ?? reference
  )

const inheritedPath = (env: NodeJS.ProcessEnv): ReadonlyArray<string> =>
  Object.keys(env)
    .filter(isPathName)
    .toSorted()
    .flatMap((name) => splitWindowsPath(env[name]))

const environmentOf = (variables: Variables): NodeJS.ProcessEnv =>
  Object.fromEntries(
    [...variables.values()]
      .filter((variable) => !isPathName(variable.name))
      .map((variable) => [variable.name, variable.value])
  )

const isPathName = (name: string): boolean => name.toUpperCase() === "PATH"

const splitWindowsPath = (path: string | undefined): ReadonlyArray<string> =>
  (path ?? "").split(";").filter((directory) => directory.length > 0)

const mergedWindowsPath = (groups: ReadonlyArray<ReadonlyArray<string>>): string => {
  const directories = new Map<string, string>()
  for (const directory of groups.flat()) {
    const key = directory.toLowerCase()
    if (!directories.has(key)) directories.set(key, directory)
  }
  return [...directories.values()].join(";")
}
