import { spawn } from "node:child_process"
import { once } from "node:events"
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { pathToFileURL } from "node:url"

import { Effect, Schema } from "effect"
import { describe, expect, it, onTestFinished, vi } from "vitest"

import { startRunner } from "./runner-boot.js"

const processesPackage = new URL("../../../packages/processes/package.json", import.meta.url)

const pipeNamesModule = `import { createRequire } from "node:module"
const koffi = createRequire(${JSON.stringify(processesPackage.href)})("koffi")
const kernel = koffi.load("kernel32.dll")
const fileType = kernel.func("uint32_t __stdcall GetFileType(intptr_t handle)")
const fileInformation = kernel.func(
  "int __stdcall GetFileInformationByHandleEx(intptr_t handle, int kind, _Out_ uint8_t *buffer, uint32_t size)"
)
const FILE_TYPE_PIPE = 3
const FILE_NAME_INFO = 2
export const pipeNames = () => {
  const names = new Set()
  const buffer = Buffer.alloc(1024)
  for (let handle = 4; handle < 0x4000; handle += 4) {
    if (fileType(handle) !== FILE_TYPE_PIPE) continue
    if (!fileInformation(handle, FILE_NAME_INFO, buffer, buffer.length)) continue
    names.add(buffer.toString("utf16le", 4, 4 + buffer.readUInt32LE(0)))
  }
  return [...names].filter((name) => name !== "")
}
`

const reportModule = `import { renameSync, writeFileSync } from "node:fs"
import { pipeNames } from "./pipe-names.mjs"
const report = process.argv[2]
writeFileSync(report + ".part", JSON.stringify(pipeNames()))
renameSync(report + ".part", report)
`

const transportModule = new URL("./process-transport.js", import.meta.resolve("@codevisor/runner"))
  .href

const startingModule = `import { spawn } from "node:child_process"
import { parentTransport } from ${JSON.stringify(transportModule)}
parentTransport().onMessage(() => undefined)
spawn(process.execPath, process.argv.slice(2), { stdio: "ignore" })
`

const decodeNames = Schema.decodeUnknownSync(Schema.Array(Schema.String))

const workspace = async () => {
  const root = mkdtempSync(join(tmpdir(), "runner-isolation-"))
  onTestFinished(() => rmSync(root, { recursive: true, force: true, maxRetries: 10 }))
  const pipeNamesPath = join(root, "pipe-names.mjs")
  const reporter = join(root, "report.mjs")
  writeFileSync(pipeNamesPath, pipeNamesModule)
  writeFileSync(reporter, reportModule)
  const { pipeNames }: { readonly pipeNames: () => ReadonlyArray<string> } = await import(
    pathToFileURL(pipeNamesPath).href
  )
  const reported = (name: string): Promise<ReadonlyArray<string>> =>
    vi.waitFor(() => decodeNames(JSON.parse(readFileSync(join(root, name), "utf8"))), {
      timeout: 20_000,
      interval: 100
    })
  return { root, reporter, pipeNames, reported }
}

describe.runIf(process.platform === "win32")("the runner's connection on Windows", () => {
  it("would be caught if a child process could see it", async () => {
    const { root, reporter, pipeNames, reported } = await workspace()
    const before = new Set(pipeNames())

    spawn(process.execPath, [reporter, join(root, "leaky")], {
      stdio: ["ignore", "ignore", "ignore", "overlapped"]
    })
    const opened = pipeNames().filter((name) => !before.has(name))

    expect(opened).toHaveLength(1)
    expect(await reported("leaky")).toEqual(expect.arrayContaining(opened))
  })

  it("is never visible to a program started by the process that opened it", async () => {
    const { root, reporter, pipeNames, reported } = await workspace()
    const starter = join(root, "starter.mjs")
    writeFileSync(starter, startingModule)
    const before = new Set(pipeNames())

    const runner = spawn(process.execPath, [starter, reporter, join(root, "program")], {
      stdio: ["ignore", "ignore", "ignore", "overlapped"]
    })
    const exited = once(runner, "exit")
    onTestFinished(async () => {
      runner.kill()
      await exited
    })
    const connection = pipeNames().filter((name) => !before.has(name))
    expect(connection).toHaveLength(1)

    const visible = await reported("program")
    expect(visible.filter((name) => connection.includes(name))).toEqual([])
  })

  it("is never visible to the terminals the runner starts", async () => {
    const { root, reporter, pipeNames, reported } = await workspace()
    const before = new Set(pipeNames())
    const runner = startRunner({
      dataDir: join(root, "data"),
      refreshLocalEnvironment: () => Promise.resolve(),
      launchEnvironment: (env) => Promise.resolve(env),
      terminalEnvironment: (env) => env,
      desktopResumed: () => Promise.resolve(),
      onTerminalsRestoring: () => undefined
    })
    onTestFinished(runner.close)
    await runner.started
    const connection = pipeNames().filter((name) => !before.has(name))
    expect(connection).not.toEqual([])

    await Effect.runPromise(
      runner.terminals.createTerminal({
        sessionId: "isolation",
        cwd: root,
        cols: 80,
        rows: 24,
        shell: process.execPath,
        args: [reporter, join(root, "terminal")]
      })
    )

    const visible = await reported("terminal")
    expect(visible.filter((name) => connection.includes(name))).toEqual([])
  }, 60_000)
})
