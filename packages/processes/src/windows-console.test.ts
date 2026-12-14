import { spawn, type SpawnOptions } from "node:child_process"
import { once } from "node:events"
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { describe, expect, it, onTestFinished } from "vitest"

const processesModule = new URL("./index.mjs", import.meta.url).href

const consoleModule = `import koffi from ${JSON.stringify(import.meta.resolve("koffi"))}
const kernel32 = koffi.load("kernel32.dll")
const list = kernel32.func("uint32 __stdcall GetConsoleProcessList(_Out_ uint32 *pids, uint32 count)")
const consoleWindow = kernel32.func("intptr_t __stdcall GetConsoleWindow()")
const isVisible = koffi.load("user32.dll").func("bool __stdcall IsWindowVisible(intptr_t window)")
export const pressBreak = kernel32.func("bool __stdcall GenerateConsoleCtrlEvent(uint32 event, uint32 group)")
export const consoleProcesses = () => {
  const pids = new Uint32Array(64)
  return [...pids.subarray(0, list(pids, pids.length))]
}
export const consoleVisible = () => isVisible(consoleWindow())
`

const serverModule = `import { execFile } from "node:child_process"
import { writeFileSync } from "node:fs"
import { promisify } from "node:util"
import { joinHiddenConsole } from ${JSON.stringify(processesModule)}
import { consoleProcesses, consoleVisible } from "./console.mjs"
const run = (code) =>
  promisify(execFile)(process.execPath, ["-e", "import('./console.mjs').then((c) => " + code + ")"])
const inConsole = () => consoleProcesses().includes(process.pid)
const before = inConsole()
await joinHiddenConsole()
const report = { before, joined: inConsole() }
if (report.joined) {
  await run("c.pressBreak(1, 0)").catch(() => undefined)
  const { stdout } = await run("console.log(JSON.stringify(c.consoleProcesses()))")
  report.shared = JSON.parse(stdout).includes(process.pid)
  report.visible = consoleVisible()
}
writeFileSync("report.json", JSON.stringify(report))
`

const runInBackground = async (
  options: SpawnOptions,
  comSpec = process.env.ComSpec
): Promise<unknown> => {
  const root = mkdtempSync(join(tmpdir(), "codevisor-console-"))
  onTestFinished(() => rmSync(root, { recursive: true, force: true, maxRetries: 10 }))
  writeFileSync(join(root, "console.mjs"), consoleModule)
  writeFileSync(join(root, "server.mjs"), serverModule)
  writeFileSync(join(root, "not-a-program.exe"), "not a program")
  const environment = Object.fromEntries(
    Object.entries(process.env).filter(([name]) => name.toLowerCase() !== "comspec")
  )
  const server = spawn(process.execPath, ["server.mjs"], {
    ...options,
    cwd: root,
    env: { ...environment, ComSpec: comSpec },
    stdio: "ignore"
  })
  const [code] = await once(server, "exit")
  expect(code).toBe(0)
  return JSON.parse(readFileSync(join(root, "report.json"), "utf8"))
}

describe.runIf(process.platform === "win32")("a background process on Windows", () => {
  it.each([
    ["joins a hidden console when it has none", { detached: true }, false],
    ["keeps the hidden console it was started in", { windowsHide: true }, true]
  ])(
    "%s, shares it with its programs and outlives their Ctrl+Break",
    async (_, options, before) => {
      expect(await runInBackground(options)).toEqual({
        before,
        joined: true,
        shared: true,
        visible: false
      })
    },
    30_000
  )

  it("keeps running without a console when the command prompt can't be started", async () => {
    expect(await runInBackground({ detached: true }, "not-a-program.exe")).toEqual({
      before: false,
      joined: false
    })
  }, 30_000)
})
