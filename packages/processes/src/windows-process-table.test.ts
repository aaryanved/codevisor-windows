import { spawn } from "node:child_process"
import { once } from "node:events"
import { basename } from "node:path"

import { describe, expect, it, onTestFinished } from "vitest"

import { processIdentity, processTree, readProcessTable, windowsProcessStart } from "./index.mjs"

describe("the process table on Windows", () => {
  it.runIf(process.platform === "win32")(
    "lists a child under this process, born after it, and forgets it once it exits",
    async () => {
      const beforeSpawn = Date.now()
      const child = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"])
      const exited = once(child, "exit")
      onTestFinished(async () => {
        if (child.exitCode === null && child.signalCode === null) child.kill()
        await exited
      })
      await once(child, "spawn")
      const started = await windowsProcessStart(child.pid!)
      expect(Math.abs(started!.getTime() - beforeSpawn)).toBeLessThan(10_000)

      const table = await readProcessTable()
      const self = table.find((entry) => entry.pid === process.pid)
      const spawned = table.find((entry) => entry.pid === child.pid)

      expect(self?.command).toBe(basename(process.execPath))
      expect(spawned).toMatchObject({
        ppid: process.pid,
        command: basename(process.execPath)
      })
      expect(BigInt(spawned!.startedAt)).toBeGreaterThan(BigInt(self!.startedAt))
      expect(processTree(table, [process.pid], false).map((entry) => entry.pid)).toContain(
        child.pid
      )

      child.kill()
      await exited
      expect(await processIdentity(child.pid!)).toBeUndefined()
      expect(await windowsProcessStart(0)).toBeUndefined()
    }
  )
})
