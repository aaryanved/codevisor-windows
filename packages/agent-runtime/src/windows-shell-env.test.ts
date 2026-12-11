import { describe, expect, it, vi } from "vitest"

import { resolveShellEnv, type ShellRunner } from "./shell-env.js"

const powerShell = "C:\\WINDOWS\\System32\\WindowsPowerShell\\v1.0\\powershell.exe"
const realRegistryTimeoutMs = 15_000

const literal = (value: string) => ({ value, expand: false })
const expandable = (value: string) => ({ value, expand: true })

const registryRunner = (registry: object) =>
  vi.fn<ShellRunner>(() => Promise.resolve(`${JSON.stringify(registry)}\r\n`))

const pathVariables = (env: NodeJS.ProcessEnv): ReadonlyArray<string> =>
  Object.keys(env).filter((key) => key.toUpperCase() === "PATH")

const resolvedFrom = (registry: object) =>
  resolveShellEnv({
    base: { Path: "C:\\server-only", SystemRoot: "C:\\Windows", TEMP: "C:\\temp", USERNAME: "me" },
    platform: "win32",
    runShell: registryRunner(registry)
  })

describe("resolveShellEnv on Windows", () => {
  it("builds the environment a new process would get from the registry", async () => {
    const runShell = registryRunner({
      machine: {
        ComSpec: expandable("%SystemRoot%\\system32\\cmd.exe"),
        USERNAME: literal("SYSTEM"),
        TEMP: expandable("%SystemRoot%\\TEMP"),
        Path: expandable("%SystemRoot%\\system32;%SystemRoot%;C:\\Program Files\\nodejs\\")
      },
      user: {
        Path: expandable(
          "%NVM_SYMLINK%;%USERPROFILE%\\.bun\\bin;%UNSET_TOOL_HOME%\\bin;C:\\Program Files\\nodejs\\"
        ),
        TEMP: expandable("%USERPROFILE%\\AppData\\Local\\Temp"),
        NVM_HOME: expandable("%USERPROFILE%\\AppData\\Local\\nvm"),
        NVM_SYMLINK: literal("C:\\nvm4w\\nodejs")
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
      { machine: { Path: literal("C:\\Windows\\system32") }, user: { Path: literal("D:\\tools") } },
      "C:\\Windows\\system32;D:\\tools;C:\\server-only"
    ],
    [
      "an empty machine Path",
      { machine: { Path: literal("") }, user: { Path: literal("D:\\tools") } },
      "D:\\tools;C:\\server-only"
    ],
    [
      "no user environment",
      { machine: { Path: literal("C:\\Windows\\system32") } },
      "C:\\Windows\\system32;C:\\server-only"
    ],
    [
      "upper-case PATH values",
      { machine: { PATH: literal("C:\\Windows\\system32") }, user: { PATH: literal("D:\\tools") } },
      "C:\\Windows\\system32;D:\\tools;C:\\server-only"
    ],
    [
      "a reference spelled in another case",
      { machine: { Path: expandable("%systemroot%\\system32") }, user: {} },
      "C:\\Windows\\system32;C:\\server-only"
    ],
    [
      "a REG_SZ Path, keeping its references literal",
      { machine: { Path: literal("%SystemRoot%\\system32") }, user: {} },
      "%SystemRoot%\\system32;C:\\server-only"
    ],
    [
      "JSON holding non-ASCII values",
      { machine: {}, user: { Path: literal("C:\\Users\\Zoë\\bin") } },
      "C:\\Users\\Zoë\\bin;C:\\server-only"
    ]
  ])("reads the registry PATH from %s", async (_case, registry, path) => {
    const resolved = await resolvedFrom(registry)

    expect(resolved.PATH).toBe(path)
  })

  it.each([
    [
      "a user value that refers to the machine value it replaces",
      { machine: { FOO: literal("m") }, user: { FOO: expandable("%FOO%;x") } },
      { FOO: "m;x" }
    ],
    [
      "values that refer to each other",
      { machine: {}, user: { A: expandable("%B%"), B: expandable("%A%") } },
      { A: "%B%", B: "%B%" }
    ],
    [
      "a reference to an undefined variable",
      { machine: {}, user: { TOOLS: expandable("%NOT_SET%\\bin") } },
      { TOOLS: "%NOT_SET%\\bin" }
    ],
    [
      "a REG_SZ value that holds a reference",
      { machine: {}, user: { JAVA_OPTS: literal("-Dlog=%TEMP%\\x") } },
      { JAVA_OPTS: "-Dlog=%TEMP%\\x" }
    ],
    [
      "a machine USERNAME",
      { machine: { USERNAME: literal("SYSTEM") }, user: {} },
      { USERNAME: "me" }
    ],
    ["a user USERNAME", { machine: {}, user: { USERNAME: literal("other") } }, { USERNAME: "me" }]
  ])("sets registry variables as Windows does for %s", async (_case, registry, variables) => {
    const resolved = await resolvedFrom(registry)

    expect(resolved).toMatchObject(variables)
  })

  it("keeps only well-formed registry values", async () => {
    const resolved = await resolvedFrom({
      machine: {},
      user: { X: 1, Y: ["a", "b"], Z: null, W: {}, KEPT: literal("yes") }
    })

    expect(resolved.KEPT).toBe("yes")
    expect(Object.keys(resolved).filter((name) => ["X", "Y", "Z", "W"].includes(name))).toEqual([])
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

  it.runIf(process.platform === "win32")(
    "reads this machine's registry through PowerShell",
    async () => {
      const systemRoot = process.env.SystemRoot ?? "C:\\Windows"
      const resolved = await resolveShellEnv({
        base: { SystemRoot: systemRoot, Path: "C:\\server-only" },
        platform: "win32"
      })

      const machineSystem = `${systemRoot}\\system32`.toLowerCase()
      expect(resolved.PATH?.toLowerCase().slice(0, machineSystem.length)).toBe(machineSystem)
    },
    realRegistryTimeoutMs
  )
})
