import { mkdtempSync, realpathSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { processIdentity } from "@codevisor/processes"
import { describe, expect, it, onTestFinished, vi } from "vitest"

import { tempDirs } from "../test-support.js"
import { commandShell, shellArguments } from "./exec-shell.js"
import { makeExecTasks } from "./exec-tasks.js"

describe("the shell a command runs in", () => {
  it("is a login shell on macOS and Linux", () => {
    expect(shellArguments("/bin/zsh", "ls; pwd")).toEqual({ args: ["-lc", "ls; pwd"] })
    expect(shellArguments("C:\\Program Files\\Git\\bin\\bash.exe", "ls")).toEqual({
      args: ["-lc", "ls"]
    })
  })

  it("is PowerShell without the user's profile, or cmd.exe, on Windows", () => {
    const { args } = shellArguments("C:\\Program Files\\PowerShell\\7\\pwsh.exe", "Get-Date")
    expect(args).toEqual(expect.arrayContaining(["-NoProfile", "-NonInteractive", "-Command"]))
    expect(args.at(-1)?.split("\n")[1]).toBe("Get-Date")
    expect(shellArguments("C:\\Windows\\System32\\CMD.EXE", 'dir "a b"')).toEqual({
      args: ["/d", "/s", "/c", '"dir "a b""'],
      windowsVerbatimArguments: true
    })
  })
})

const windowsTasks = () => {
  const directory = realpathSync.native(mkdtempSync(join(tmpdir(), "codevisor exec-")))
  tempDirs.push(directory)
  const env = { ...process.env, SHELL: "" }
  const tasks = makeExecTasks({ directory, shell: commandShell(env), env: () => env })
  onTestFinished(() => tasks.closeAll())
  const run = async (command: string, timeoutMs = 60_000) => {
    const result = await tasks.run({ command, description: "test", cwd: directory, timeoutMs })
    return { ...result, output: result.output.replaceAll("\r\n", "\n") }
  }
  return { tasks, directory, run }
}

const nodeThat = (script: string): string => `& '${process.execPath}' -e '${script}'`

describe.runIf(process.platform === "win32")("running a command on Windows", () => {
  it("returns its output and exit code", async () => {
    const { directory, run } = windowsTasks()
    expect(await run(nodeThat("process.exit(3)"))).toMatchObject({ exitCode: 3, output: "" })
    expect(await run(`${nodeThat("process.exit(3)")}; Write-Output 'héllo "you" ✓'`)).toMatchObject(
      {
        exitCode: 0,
        output: 'héllo "you" ✓\n'
      }
    )
    expect((await run("(Get-Location).Path")).output).toBe(`${directory}\n`)
    const missing = await run("Get-Item .\\missing.txt")
    expect(missing.exitCode).toBe(1)
    expect(missing.output).toContain("missing.txt")
    expect((await run("if (")).exitCode).toBe(1)
    expect(await run(`${nodeThat("console.error(1)")} 2>&1`)).toMatchObject({ exitCode: 0 })
    expect((await run(`${nodeThat("console.error(1); process.exit(4)")} 2>&1`)).exitCode).toBe(4)
    expect((await run(`${nodeThat("process.exit(0)")}; Get-Item .\\missing.txt`)).exitCode).toBe(1)
  }, 120_000)

  it("stops everything the command started", async () => {
    const { tasks, directory } = windowsTasks()
    const { taskId } = tasks.start(
      {
        command: nodeThat("console.log(process.pid); setTimeout(() => {}, 60000)"),
        description: "server",
        cwd: directory
      },
      () => {}
    )
    const pid = await vi.waitFor(
      async () => {
        const [line] = (await tasks.readTail(taskId, 1)) ?? []
        expect(line).toMatch(/^\d+/)
        return Number(line)
      },
      { timeout: 30_000 }
    )
    expect((await tasks.stop(taskId))?.state).toBe("stopped")
    await vi.waitFor(async () => expect(await processIdentity(pid)).toBeUndefined())
  }, 60_000)

  it("answers a timed-out command even when a program it left behind holds its output", async () => {
    const { run } = windowsTasks()
    const result = await run(
      `cmd /c "cd /d C:\\ && start /b ping -n 30 127.0.0.1"; Start-Sleep 60`,
      8_000
    )
    expect(result.timedOut).toBe(true)
    expect(result.durationMs).toBeLessThan(25_000)
  }, 60_000)
})
