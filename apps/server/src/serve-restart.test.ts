import { spawn } from "node:child_process"
import { once } from "node:events"
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { describe, expect, it, onTestFinished, vi } from "vitest"

import { startAfterExit } from "./serve-restart.js"

const recordArguments = `require("node:fs").writeFileSync(process.argv[1], process.argv.slice(2).join("|"))`

const setUp = async () => {
  const root = mkdtempSync(join(tmpdir(), "codevisor serve restart "))
  const server = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "ignore" })
  const exited = once(server, "exit")
  onTestFinished(async () => {
    server.kill()
    await exited
    rmSync(root, { recursive: true, force: true })
  })
  await once(server, "spawn")
  const started = (name: string) => existsSync(join(root, name))
  const command = (name: string) => [
    process.execPath,
    "-e",
    recordArguments,
    join(root, name),
    "--name",
    'my "PC" 100%'
  ]
  const recorded = (name: string) =>
    vi.waitFor(() => expect(readFileSync(join(root, name), "utf8")).toBe('--name|my "PC" 100%'), {
      timeout: 10_000
    })
  return { server, exited, started, command, recorded }
}

describe("starting the updated server", () => {
  it("waits for the running one to exit", async () => {
    const { server, exited, started, command, recorded } = await setUp()

    const gone = spawn(process.execPath, ["-e", ""], { stdio: "ignore" })
    await once(gone, "exit")

    await startAfterExit(server.pid ?? 0, command("waiting"))
    await startAfterExit(gone.pid ?? 0, command("immediate"))
    await recorded("immediate")
    expect(started("waiting")).toBe(false)

    server.kill()
    await exited
    await recorded("waiting")
  })

  it("starts anyway when the running one takes too long", async () => {
    const { server, command, recorded } = await setUp()

    await startAfterExit(server.pid ?? 0, command("late"), 500)

    await recorded("late")
    expect(server.exitCode).toBeNull()
  })
})
