import { spawn } from "node:child_process"
import { once } from "node:events"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { processIdentity, stopProcesses } from "@codevisor/processes"
import { describe, expect, it, onTestFinished, vi } from "vitest"

import { stopLaunched } from "./stop-launched.js"

const agent = "setTimeout(() => {}, 60_000)"
describe("stopping an agent that was launched for a sign-in", () => {
  it("ends the launched process", async () => {
    const child = spawn(process.execPath, ["-e", agent], { stdio: "ignore" })
    await once(child, "spawn")
    stopLaunched(child)
    await once(child, "exit")
    expect(await processIdentity(child.pid!)).toBeUndefined()
    expect(() => stopLaunched(child)).not.toThrow()
  })

  it.runIf(process.platform === "win32")("ends the agent behind a command file too", async () => {
    const directory = mkdtempSync(join(tmpdir(), "codevisor-stop-"))
    onTestFinished(() => rmSync(directory, { force: true, recursive: true, maxRetries: 10 }))
    const script = join(directory, "agent.js")
    const launcher = join(directory, "agent.cmd")
    writeFileSync(script, `process.stdout.write(String(process.pid)); ${agent}`)
    writeFileSync(launcher, `@"${process.execPath}" "${script}"\r\n`)
    const child = spawn("cmd.exe", ["/d", "/c", launcher], { stdio: ["ignore", "pipe", "ignore"] })
    const [output] = await once(child.stdout, "data")
    const behind = await processIdentity(Number(String(output)))
    if (behind === undefined) throw new Error("The command file's agent isn't running")
    onTestFinished(() => stopProcesses([behind], { graceMs: 0 }))

    stopLaunched(child)

    await once(child, "exit")
    await vi.waitFor(async () => expect(await processIdentity(behind.pid)).toBeUndefined())
  })
})
