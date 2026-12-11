import { describe, expect, it, vi } from "vitest"

import { resolveShellEnv, type ShellRunner } from "./shell-env.js"

const powerShell = "C:\\WINDOWS\\System32\\WindowsPowerShell\\v1.0\\powershell.exe"

const registryRunner = (registry: object) =>
  vi.fn<ShellRunner>(() => Promise.resolve(`${JSON.stringify(registry)}\r\n`))

const pathVariables = (env: NodeJS.ProcessEnv): ReadonlyArray<string> =>
  Object.keys(env).filter((key) => key.toUpperCase() === "PATH")

describe("resolveShellEnv on Windows", () => {
  it("builds the environment a new process would get from the registry", async () => {
    const runShell = registryRunner({
      machine: {
        ComSpec: "%SystemRoot%\\system32\\cmd.exe",
        USERNAME: "SYSTEM",
        TEMP: "%SystemRoot%\\TEMP",
        Path: "%SystemRoot%\\system32;%SystemRoot%;C:\\Program Files\\nodejs\\"
      },
      user: {
        Path: "%NVM_SYMLINK%;%USERPROFILE%\\.bun\\bin;%UNSET_TOOL_HOME%\\bin;C:\\Program Files\\nodejs\\",
        TEMP: "%USERPROFILE%\\AppData\\Local\\Temp",
        NVM_HOME: "%USERPROFILE%\\AppData\\Local\\nvm",
        NVM_SYMLINK: "C:\\nvm4w\\nodejs"
      }
    })
    const base = {
      Path: "c:\\windows\\System32;C:\\server-only",
      SystemRoot: "C:\\WINDOWS",
      USERPROFILE: "C:\\Users\\me",
      USERNAME: "me",
      TEMP: "C:\\stale-temp"
    }

    const resolved = await resolveShellEnv({ base, platform: "win32", runShell })

    expect(resolved.PATH?.split(";")).toEqual([
      "C:\\WINDOWS\\system32",
      "C:\\WINDOWS",
      "C:\\Program Files\\nodejs\\",
      "C:\\nvm4w\\nodejs",
      "C:\\Users\\me\\.bun\\bin",
      "%UNSET_TOOL_HOME%\\bin",
      "C:\\server-only"
    ])
    expect(pathVariables(resolved)).toEqual(["PATH"])
    expect(resolved).toMatchObject({
      ComSpec: "C:\\WINDOWS\\system32\\cmd.exe",
      NVM_HOME: "C:\\Users\\me\\AppData\\Local\\nvm",
      TEMP: "C:\\Users\\me\\AppData\\Local\\Temp",
      USERNAME: "me",
      USERPROFILE: "C:\\Users\\me"
    })
    expect(resolved.HOME).toBeUndefined()
    expect(runShell).toHaveBeenCalledExactlyOnceWith(
      powerShell,
      ["-NoProfile", "-NonInteractive", "-Command", expect.any(String)],
      5000,
      base
    )
  })

  it.each([
    [
      "plain values",
      { machine: { Path: "C:\\Windows\\system32" }, user: { Path: "D:\\tools" } },
      "C:\\Windows\\system32;D:\\tools;C:\\server-only"
    ],
    [
      "an empty machine Path",
      { machine: { Path: "" }, user: { Path: "D:\\tools" } },
      "D:\\tools;C:\\server-only"
    ],
    [
      "no user environment",
      { machine: { Path: "C:\\Windows\\system32" } },
      "C:\\Windows\\system32;C:\\server-only"
    ],
    [
      "upper-case PATH values",
      { machine: { PATH: "C:\\Windows\\system32" }, user: { PATH: "D:\\tools" } },
      "C:\\Windows\\system32;D:\\tools;C:\\server-only"
    ],
    [
      "a reference spelled in another case",
      { machine: { Path: "%systemroot%\\system32" }, user: {} },
      "C:\\Windows\\system32;C:\\server-only"
    ],
    [
      "non-ASCII folders",
      { machine: {}, user: { Path: "C:\\Users\\Zoë\\bin" } },
      "C:\\Users\\Zoë\\bin;C:\\server-only"
    ]
  ])("reads the registry PATH from %s", async (_case, registry, path) => {
    const resolved = await resolveShellEnv({
      base: { Path: "C:\\server-only", SystemRoot: "C:\\Windows" },
      platform: "win32",
      runShell: registryRunner(registry)
    })

    expect(resolved.PATH).toBe(path)
  })

  it("keeps every spelling of the server's PATH, the one children see first", async () => {
    const resolved = await resolveShellEnv({
      base: { Path: "C:\\from-path", PATH: "C:\\from-upper" },
      platform: "win32",
      runShell: registryRunner({ machine: {}, user: {} })
    })

    expect(resolved.PATH).toBe("C:\\from-upper;C:\\from-path")
    expect(pathVariables(resolved)).toEqual(["PATH"])
  })

  it.each([
    ["the registry can't be read in time", () => Promise.reject(new Error("timed out"))],
    ["the output isn't JSON", () => Promise.resolve("Access is denied.\r\n")],
    ["the output isn't an object", () => Promise.resolve("[]")]
  ])("keeps the server's environment when %s", async (_case, read: () => Promise<string>) => {
    const runShell = vi.fn<ShellRunner>(read)

    const resolved = await resolveShellEnv({
      base: { Path: "C:\\server-only", TEMP: "C:\\temp" },
      platform: "win32",
      timeoutMs: 123,
      runShell
    })

    expect(resolved).toEqual({ PATH: "C:\\server-only", TEMP: "C:\\temp" })
    expect(runShell.mock.calls[0]?.slice(0, 3)).toEqual([
      "C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe",
      ["-NoProfile", "-NonInteractive", "-Command", expect.any(String)],
      123
    ])
  })
})
