import { spawn } from "node:child_process"
import { once } from "node:events"

const EXIT_LIMIT_MS = 30_000

const waitThenStart = `
const { spawn } = require("node:child_process")
const [pid, limit, program, ...args] = process.argv.slice(1)
const deadline = Date.now() + Number(limit)
const running = () => {
  try {
    process.kill(Number(pid), 0)
    return true
  } catch {
    return false
  }
}
const timer = setInterval(() => {
  if (running() && Date.now() < deadline) return
  clearInterval(timer)
  spawn(program, args, { detached: true, stdio: "ignore" }).unref()
}, 100)
`

export const startAfterExit = async (
  pid: number,
  command: ReadonlyArray<string>,
  limitMs = EXIT_LIMIT_MS
): Promise<void> => {
  const waiting = spawn(
    process.execPath,
    ["-e", waitThenStart, String(pid), String(limitMs), ...command],
    { detached: true, stdio: "ignore" }
  )
  waiting.unref()
  await once(waiting, "spawn")
}
