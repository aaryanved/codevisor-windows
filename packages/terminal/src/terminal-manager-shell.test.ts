import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"

import { describe, expect, it } from "vitest"

import { makeTerminalManager } from "./index.js"
import { run, makeSpawner } from "./test-support.js"

const terminal = (sessionId: string) => ({ sessionId, cwd: "/tmp", cols: 80, rows: 24 })

const USER_ID = 501
const savedProgram = {
  argv: ["claude", "--resume"],
  cwd: "/tmp",
  cwdFromReport: true,
  uid: USER_ID
}
const onLinux = { env: { SHELL: "/bin/sh" }, platform: "linux", userId: USER_ID } as const

const windowsSystem = {
  SystemRoot: "C:\\Windows",
  ComSpec: "C:\\Windows\\system32\\cmd.exe",
  Path: "C:\\Windows\\system32"
}
const powerShell7 = "C:\\Program Files\\PowerShell\\7\\pwsh.exe"
const windowsPowerShell = "C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe"
const toolsPowerShell7 = "D:\\Tools\\PowerShell\\pwsh.exe"
const gitBash = "C:\\Program Files\\Git\\bin\\bash.exe"
const nothingInstalled: ReadonlyArray<string> = []

const restoredWhileWaiting = async () => {
  const before = makeTerminalManager({ ...onLinux, spawner: makeSpawner() })
  await run(before.createTerminal(terminal("kept")))
  await run(before.createTerminal(terminal("closed-while-waiting")))
  const terminals = before
    .snapshotTerminals()
    .terminals.map((entry) => ({ ...entry, resume: savedProgram }))
  const desktop = Promise.withResolvers<void>()
  const spawner = makeSpawner()
  const display: { now?: string } = {}
  const manager = makeTerminalManager({
    ...onLinux,
    spawner,
    launchEnvironment: (env) =>
      display.now === undefined ? env : { ...env, DISPLAY: display.now },
    restoreAfter: desktop.promise
  })
  manager.restoreTerminals({ version: 4, terminals })
  return { manager, spawner, desktop, display }
}

describe("@codevisor/terminal terminal manager shell resolution", () => {
  it("launches macOS shells with the bundled Ghostty terminal environment", async () => {
    const spawner = makeSpawner()
    const manager = makeTerminalManager({
      env: {
        COLORTERM: "legacy",
        TERM: "xterm-256color",
        TERMINFO: "/tmp/missing",
        TERM_PROGRAM: "other"
      },
      platform: "darwin",
      spawner
    })

    await run(
      manager.createTerminal(
        { sessionId: "session-ghostty", cwd: "/tmp", cols: 80, rows: 24 },
        { TERM: "vt100" }
      )
    )

    const terminalEnv = spawner.requests[0]?.env
    expect(terminalEnv).toMatchObject({
      COLORTERM: "truecolor",
      TERM: "xterm-ghostty",
      TERM_PROGRAM: "ghostty"
    })
    const terminfoDirectory = terminalEnv?.TERMINFO
    expect(terminfoDirectory).toBeTypeOf("string")
    expect(existsSync(join(terminfoDirectory!, "78", "xterm-ghostty"))).toBe(true)
    expect(existsSync(join(terminfoDirectory!, "67", "ghostty"))).toBe(true)
    expect(existsSync(join(terminfoDirectory!, "x", "xterm-ghostty"))).toBe(true)
    expect(existsSync(join(terminfoDirectory!, "g", "ghostty"))).toBe(true)
    expect(readFileSync(join(terminfoDirectory!, "x", "xterm-ghostty"))).toEqual(
      readFileSync(join(terminfoDirectory!, "78", "xterm-ghostty"))
    )
    expect(readFileSync(join(terminfoDirectory!, "g", "ghostty"))).toEqual(
      readFileSync(join(terminfoDirectory!, "67", "ghostty"))
    )
  })

  it("applies the launch environment to each terminal as it starts, after its overrides", async () => {
    const spawner = makeSpawner()
    let display = ":1"
    const manager = makeTerminalManager({
      env: { SHELL: "/bin/sh" },
      platform: "linux",
      spawner,
      launchEnvironment: (env) => (env.DISPLAY === undefined ? { ...env, DISPLAY: display } : env)
    })

    await run(manager.createTerminal(terminal("first")))
    display = ":4"
    await run(manager.createTerminal(terminal("after-the-desktop-moved")))
    await run(manager.createTerminal(terminal("with-its-own-display"), { DISPLAY: ":9" }))

    expect(spawner.requests.map((request) => request.env.DISPLAY)).toEqual([":1", ":4", ":9"])
  })

  it("waits for a launch environment that has to be fetched, and fails the terminal when it can't be", async () => {
    const spawner = makeSpawner()
    const manager = makeTerminalManager({
      env: { SHELL: "/bin/sh" },
      platform: "linux",
      spawner,
      launchEnvironment: (env) =>
        env.DISPLAY === ":0"
          ? Promise.reject(new Error("The server disconnected"))
          : Promise.resolve({ ...env, DISPLAY: ":2" })
    })

    await run(manager.createTerminal(terminal("fetched")))
    const failed = run(manager.createTerminal(terminal("unreachable"), { DISPLAY: ":0" }))

    await expect(failed).rejects.toMatchObject({ message: "The server disconnected" })
    expect(spawner.requests.map((request) => request.env.DISPLAY)).toEqual([":2"])
  })

  it("starts restored terminals once what they wait for is there, with the environment as it is then", async () => {
    const waiting = await restoredWhileWaiting()
    await run(waiting.manager.closeTerminalForSession("closed-while-waiting"))
    expect(waiting.spawner.requests).toEqual([])

    waiting.display.now = ":1"
    waiting.desktop.resolve()
    await waiting.desktop.promise

    expect(
      waiting.spawner.requests.map((request) => [request.sessionId, request.env.DISPLAY])
    ).toEqual([["kept", ":1"]])
  })

  it("keeps a restored terminal's saved program in snapshots while it waits to start", async () => {
    const waiting = await restoredWhileWaiting()

    const kept = waiting.manager
      .snapshotTerminals()
      .terminals.find((entry) => entry.sessionId === "kept")

    expect(kept?.resume).toEqual(savedProgram)
  })

  it("uses the portable 256-color terminal name for Linux profiles", async () => {
    const spawner = makeSpawner()
    const manager = makeTerminalManager({
      env: { TERM: "xterm-ghostty" },
      platform: "linux",
      spawner
    })

    await run(
      manager.createTerminal({
        sessionId: "session-linux-term",
        cwd: "/tmp/project",
        cols: 80,
        rows: 24
      })
    )

    expect(spawner.requests[0]?.env).toMatchObject({
      COLORTERM: "truecolor",
      TERM: "xterm-256color",
      TERM_PROGRAM: "ghostty"
    })
    expect(spawner.requests[0]?.env.TERMINFO).toBeUndefined()
  })

  it("prefers an executable SHELL from the manager environment", async () => {
    const spawner = makeSpawner()
    const manager = makeTerminalManager({
      env: { SHELL: "/bin/zsh" },
      platform: "linux",
      executableExists: () => true,
      userShell: () => "/bin/bash",
      spawner
    })

    await run(
      manager.createTerminal({
        sessionId: "session-env-shell",
        cwd: "/tmp/project",
        cols: 80,
        rows: 24
      })
    )

    expect(spawner.requests[0]?.shell).toBe("/bin/zsh")
  })

  it("uses the passwd shell when a service environment has no SHELL", async () => {
    const spawner = makeSpawner()
    const manager = makeTerminalManager({
      env: {},
      platform: "linux",
      executableExists: (path) => path === "/usr/bin/fish",
      userShell: () => "/usr/bin/fish",
      spawner
    })

    await run(
      manager.createTerminal({
        sessionId: "session-passwd-shell",
        cwd: "/tmp/project",
        cols: 80,
        rows: 24
      })
    )

    expect(spawner.requests[0]?.shell).toBe("/usr/bin/fish")
  })

  it("skips unusable discovered shells and falls back to /bin/sh", async () => {
    const spawner = makeSpawner()
    const manager = makeTerminalManager({
      env: { SHELL: "/missing/env-shell" },
      platform: "linux",
      executableExists: () => false,
      userShell: () => "/missing/passwd-shell",
      spawner
    })

    await run(
      manager.createTerminal({
        sessionId: "session-fallback-shell",
        cwd: "/tmp/project",
        cols: 80,
        rows: 24
      })
    )

    expect(spawner.requests[0]?.shell).toBe("/bin/sh")
  })

  it("falls back when an automatically discovered shell is not executable", async () => {
    const spawner = makeSpawner()
    const manager = makeTerminalManager({
      env: { SHELL: "/codevisor-test/missing-shell" },
      platform: "linux",
      userShell: () => undefined,
      spawner
    })

    await run(
      manager.createTerminal({
        sessionId: "session-missing-shell",
        cwd: "/tmp/project",
        cols: 80,
        rows: 24
      })
    )

    expect(spawner.requests[0]?.shell).toBe("/bin/sh")
  })

  it.each([
    [
      "PowerShell 7 from the PATH before Program Files",
      {
        ...windowsSystem,
        SHELL: "/usr/bin/bash",
        Path: "C:\\Windows\\system32;D:\\Tools\\PowerShell"
      },
      [toolsPowerShell7, powerShell7, windowsPowerShell],
      toolsPowerShell7
    ],
    [
      "PowerShell 7 from the default Program Files",
      windowsSystem,
      [powerShell7, windowsPowerShell],
      powerShell7
    ],
    [
      "Windows PowerShell when PowerShell 7 is not installed",
      windowsSystem,
      [windowsPowerShell],
      windowsPowerShell
    ],
    [
      "PowerShell 7 from a quoted PATH entry",
      { ...windowsSystem, Path: 'C:\\Windows\\system32;"D:\\Tools\\PowerShell"' },
      [toolsPowerShell7],
      toolsPowerShell7
    ],
    [
      "PowerShell 7 from either spelling of PATH",
      { SystemRoot: "C:\\Windows", PATH: "C:\\Windows\\system32", Path: "D:\\Tools\\PowerShell" },
      [toolsPowerShell7],
      toolsPowerShell7
    ],
    [
      "PowerShell 7 from Program Files when it is not on the PATH",
      { SystemRoot: "C:\\Windows", ProgramFiles: "D:\\Apps", Path: "C:\\Windows\\system32" },
      ["D:\\Apps\\PowerShell\\7\\pwsh.exe", windowsPowerShell],
      "D:\\Apps\\PowerShell\\7\\pwsh.exe"
    ],
    [
      "the ComSpec shell when no PowerShell is there",
      windowsSystem,
      [windowsSystem.ComSpec],
      windowsSystem.ComSpec
    ],
    [
      "the system cmd.exe when ComSpec is missing",
      windowsSystem,
      nothingInstalled,
      "C:\\Windows\\System32\\cmd.exe"
    ],
    [
      "the system cmd.exe when ComSpec is unset",
      { SYSTEMROOT: "D:\\Windows", ComSpec: "" },
      nothingInstalled,
      "D:\\Windows\\System32\\cmd.exe"
    ],
    ["an executable SHELL", { ...windowsSystem, SHELL: gitBash }, [gitBash, powerShell7], gitBash]
  ])("starts Windows terminals in %s", async (_case, env, installed, shell) => {
    const spawner = makeSpawner()
    const manager = makeTerminalManager({
      env,
      platform: "win32",
      executableExists: (path) => installed.includes(path),
      userShell: () => undefined,
      spawner
    })

    await run(manager.createTerminal(terminal("session-windows-shell")))

    expect(spawner.requests[0]?.shell).toBe(shell)
  })
})
