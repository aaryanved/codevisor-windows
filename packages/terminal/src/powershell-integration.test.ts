import { cpSync, mkdirSync, mkdtempSync, realpathSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { pathToFileURL } from "node:url"

import { spawn } from "node-pty"
import { describe, expect, it, onTestFinished, vi } from "vitest"

import { BUNDLED_GHOSTTY_RESOURCES_DIRECTORY, withShellIntegration } from "./shell-integration.js"

const osc = (text: string): string => `\u001b]${text}\u0007`
const promptStart = osc("133;A")
const promptEnd = osc("133;B")
const commandStart = osc("133;C")
const finished = (code: number): string => osc(`133;D;${code}`)

const start = async ({ profile = "", firstPrompt = promptEnd } = {}) => {
  const folder = realpathSync.native(mkdtempSync(join(tmpdir(), "codevisor powershell ")))
  mkdirSync(join(folder, "a folder"))
  const resources = join(folder, "it's o\u2019brien's")
  cpSync(join(BUNDLED_GHOSTTY_RESOURCES_DIRECTORY, "powershell"), join(resources, "powershell"), {
    recursive: true
  })

  const { args, env } = withShellIntegration(
    "powershell.exe",
    ["-NoLogo", "-NoProfile"],
    process.env,
    { resourcesDirectory: resources, platform: "win32" }
  )
  const launched = [...args.slice(0, -1), `${profile}; ${args.at(-1)}`]
  let output = ""
  const exited = Promise.withResolvers<void>()
  const pty = spawn("powershell.exe", launched, { env, cwd: folder, cols: 120, rows: 30 })
  pty.onData((data) => {
    output += data
  })
  pty.onExit(() => exited.resolve())
  onTestFinished(async () => {
    pty.write("exit\r")
    await exited.promise
    rmSync(folder, { recursive: true, force: true, maxRetries: 10 })
  })

  const shownUntil = (end: string, from: number): Promise<string> =>
    vi.waitFor(
      () => {
        const shown = output.slice(from)
        expect(shown).toContain(end)
        return shown
      },
      { timeout: 20_000 }
    )
  const type = (line: string, end = promptEnd): Promise<string> => {
    const from = output.length
    pty.write(`${line}\r`)
    return shownUntil(end, from)
  }
  return { folder, firstPrompt: await shownUntil(firstPrompt, 0), type }
}

describe.runIf(process.platform === "win32")("PowerShell's integration on Windows", () => {
  it("reports the folder, the running command and how it ended", async () => {
    const { folder, firstPrompt, type } = await start()
    expect(firstPrompt).toContain(promptStart)
    expect(firstPrompt).toContain(osc(`7;${pathToFileURL(folder).href}`))
    expect(firstPrompt).not.toContain("133;D")

    const moved = await type("cd 'a folder'")
    expect(moved).toContain(";cd 'a folder'\u0007")
    expect(moved).toContain(commandStart)
    expect(moved).toContain(finished(0))
    expect(moved).toContain(osc(`7;${pathToFileURL(join(folder, "a folder")).href}`))

    expect(await type("cmd /c exit 7")).toContain(finished(7))
    expect(await type("Get-Item missing")).toContain(finished(1))
    expect(await type("cmd /c exit 7")).toContain(finished(7))
    expect(await type('"code $LASTEXITCODE"')).toContain("code 7")

    const empty = await type("")
    expect(empty).not.toContain(commandStart)
    expect(empty).not.toContain("133;D")

    expect(await type("cd HKLM:")).not.toContain("file:")
  }, 60_000)

  it("keeps working under a profile with strict settings, showing the prompt as it was", async () => {
    const { firstPrompt, type } = await start({
      profile:
        "Set-StrictMode -Version Latest; $ErrorActionPreference = 'Stop'; function prompt { 'mine> '; 0 }"
    })
    expect(firstPrompt).toContain("mine> \u001b")
    expect(await type("$Error.Clear()")).toContain(finished(0))
    expect(await type("cmd /c exit 7")).toContain(finished(7))
    expect(await type('"errors $($Error.Count)"')).toContain("errors 0")
    expect(await type("Get-Item missing")).toContain(finished(1))
  }, 60_000)

  it("ends the command even after the prompt is replaced", async () => {
    const { type } = await start()
    await type("function prompt { 'n' + 'ew> ' }", "new> ")
    expect(await type("cd .", commandStart)).toContain(finished(0))
  }, 60_000)

  it("leaves titles to programs when it can't tell that a command started", async () => {
    const { firstPrompt } = await start({
      profile: "Remove-Module PSReadLine",
      firstPrompt: "> "
    })
    expect(firstPrompt).toContain("\u001b]7;file:")
    expect(firstPrompt).not.toContain("133;")
  }, 60_000)
})
