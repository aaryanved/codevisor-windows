import { win32 } from "node:path"

export const locateWindowsExecutable = (
  name: string,
  env: NodeJS.ProcessEnv,
  isFile: (path: string) => boolean
): string | undefined => {
  if (name.startsWith("~/")) {
    const home = windowsVariable(env, "USERPROFILE") ?? windowsVariable(env, "HOME")
    if (home === undefined) return undefined
    return launchable(win32.join(home, name.slice(2))).find(isFile)
  }
  if (win32.isAbsolute(name)) return launchable(name).find(isFile)

  for (const directory of searchDirectories(env)) {
    const found = launchable(win32.join(directory, name)).find(isFile)
    if (found !== undefined) return found
  }
  return undefined
}

const launchableExtensions = [".com", ".exe"]

const launchable = (path: string): ReadonlyArray<string> =>
  launchableExtensions.includes(win32.extname(path).toLowerCase())
    ? [path]
    : launchableExtensions.map((extension) => `${path}${extension}`)

const searchDirectories = (env: NodeJS.ProcessEnv): ReadonlyArray<string> =>
  (windowsVariable(env, "PATH") ?? "")
    .split(";")
    .map((directory) => directory.trim().replace(/^"(.*)"$/, "$1"))
    .filter((directory) => directory.length > 0)

const windowsVariable = (env: NodeJS.ProcessEnv, name: string): string | undefined => {
  const key = Object.keys(env)
    .toSorted()
    .find((candidate) => candidate.toUpperCase() === name)
  const value = key === undefined ? undefined : env[key]
  return value === "" ? undefined : value
}
