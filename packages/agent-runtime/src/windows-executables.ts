import { win32 } from "node:path"

export const locateWindowsExecutable = (
  name: string,
  env: NodeJS.ProcessEnv,
  isFile: (path: string) => boolean
): string | undefined => locateWindowsExecutables(name, env, isFile)[0]

export const locateWindowsExecutables = (
  name: string,
  env: NodeJS.ProcessEnv,
  isFile: (path: string) => boolean
): ReadonlyArray<string> =>
  locationsOf(name, env).flatMap((path) => launchable(path).find(isFile) ?? [])

const locationsOf = (name: string, env: NodeJS.ProcessEnv): ReadonlyArray<string> => {
  if (name.startsWith("~/")) {
    const home = windowsVariable(env, "USERPROFILE") ?? windowsVariable(env, "HOME")
    return home === undefined ? [] : [win32.join(home, name.slice(2))]
  }
  if (win32.isAbsolute(name)) return [name]
  return searchDirectories(env).map((directory) => win32.join(directory, name))
}

const launchableExtensions = [".com", ".exe", ".bat", ".cmd"]

const launchable = (path: string): ReadonlyArray<string> =>
  launchableExtensions.includes(win32.extname(path).toLowerCase())
    ? [path]
    : launchableExtensions.map((extension) => `${path}${extension}`)

const searchDirectories = (env: NodeJS.ProcessEnv): ReadonlyArray<string> =>
  (windowsVariable(env, "PATH") ?? "")
    .split(";")
    .map((directory) => directory.trim().replace(/^"(.*)"$/, "$1"))
    .filter((directory) => directory.length > 0)

export const windowsVariable = (env: NodeJS.ProcessEnv, name: string): string | undefined => {
  const key = Object.keys(env)
    .toSorted()
    .find((candidate) => candidate.toUpperCase() === name)
  const value = key === undefined ? undefined : env[key]
  return value === "" ? undefined : value
}
