import { spawn, type ChildProcess } from "node:child_process"

import {
  listProcessIdentities,
  processTree,
  sameProcess,
  type ProcessIdentity
} from "@codevisor/processes"
import { describe, expect, it, onTestFinished } from "vitest"

import { ownedProcessesIn, reapRunnerProcesses } from "./runner-reaping.js"

const processes = import.meta.resolve("@codevisor/processes")

const fakeRunner = `
import { spawn } from "node:child_process"
import { ownedProcesses, trackProcessTree, watchOwnedProcesses } from ${JSON.stringify(processes)}

watchOwnedProcesses(() => process.send({ type: "processes", processes: ownedProcesses() }))
const waiting = "setTimeout(() => {}, 60_000)"
const starting = (options) =>
  "require('node:child_process').spawn(process.execPath, ['-e', '" + waiting + "'], " + options + "); " + waiting
const run = (script, options) => spawn(process.execPath, ["-e", script], { stdio: "ignore", ...options })
run(waiting)
const harness = run(starting("{ stdio: 'ignore' }"), { detached: true })
await trackProcessTree(harness.pid)
const escaping = run(starting("{ detached: true, stdio: 'ignore' }"), { detached: true })
await trackProcessTree(escaping.pid)
process.send({ type: "started", harness: harness.pid, escaping: escaping.pid })
setTimeout(() => {}, 60_000)
`

interface StartedTrees {
  readonly harness: number
  readonly escaping: number
}

const startRunner = (): {
  readonly runner: ChildProcess
  readonly started: Promise<StartedTrees>
  readonly owned: () => ReadonlyArray<ProcessIdentity>
  readonly holdingChildOf: (
    ...parents: ReadonlyArray<number>
  ) => Promise<ReadonlyArray<ProcessIdentity>>
} => {
  const runner = spawn(process.execPath, ["--input-type=module", "-e", fakeRunner], {
    detached: true,
    stdio: ["ignore", "ignore", "inherit", "ipc"]
  })
  let owned: ReadonlyArray<ProcessIdentity> = []
  const waiting = new Set<() => void>()
  const started = Promise.withResolvers<StartedTrees>()
  runner.on("message", (message) => {
    if (
      typeof message === "object" &&
      message !== null &&
      "harness" in message &&
      "escaping" in message
    )
      started.resolve({ harness: Number(message.harness), escaping: Number(message.escaping) })
    owned = ownedProcessesIn(message) ?? owned
    for (const check of waiting) check()
  })
  return {
    runner,
    started: started.promise,
    owned: () => owned,
    holdingChildOf: (...parents) =>
      new Promise((resolve) => {
        const check = () => {
          if (!parents.every((pid) => owned.some((entry) => entry.ppid === pid))) return

          waiting.delete(check)
          resolve(owned)
        }
        waiting.add(check)
        check()
      })
  }
}

const survivors = async (
  watched: ReadonlyArray<ProcessIdentity>
): Promise<ReadonlyArray<ProcessIdentity>> => {
  const table = await listProcessIdentities({ notBefore: performance.now() })
  return watched.filter((entry) => table.some((current) => sameProcess(entry, current)))
}

const killAll = (entries: ReadonlyArray<ProcessIdentity>): void => {
  for (const entry of entries) {
    try {
      process.kill(entry.pid, "SIGKILL")
    } catch {}
  }
}

describe("a runner that is killed outright", () => {
  it("leaves nothing it started running, however it was started", async () => {
    const { runner, started: trees, owned: ownedNow, holdingChildOf } = startRunner()
    const runnerPid = runner.pid!
    onTestFinished(async () => {
      const table = await listProcessIdentities({ notBefore: performance.now() })
      const running = runner.exitCode === null && runner.signalCode === null
      const tree = running ? processTree(table, [runnerPid]) : []
      killAll([...tree, ...(await survivors(ownedNow()))])
    })
    const { harness, escaping } = await trees
    const owned = await holdingChildOf(harness, escaping)
    const table = await listProcessIdentities({ notBefore: performance.now() })
    const started = [...processTree(table, [runnerPid], false), ...owned]
    onTestFinished(async () => killAll(await survivors(started)))
    const tracked = new Set(owned.map((entry) => entry.pid))
    expect(started.filter((entry) => !tracked.has(entry.pid))).not.toEqual([])

    const exited = new Promise((resolve) => runner.once("exit", resolve))
    runner.kill("SIGKILL")
    await exited
    process.kill(escaping, "SIGKILL")
    expect(await survivors(started)).not.toEqual([])

    await reapRunnerProcesses(runnerPid, owned)

    expect(await survivors(started)).toEqual([])
  }, 15_000)
})
