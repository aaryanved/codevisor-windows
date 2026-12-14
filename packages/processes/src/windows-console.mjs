import { spawn } from "node:child_process"
import { once } from "node:events"
import { setTimeout as sleep } from "node:timers/promises"
import { isatty } from "node:tty"

import koffi from "koffi"

/* v8 ignore start */
const ATTACH_ATTEMPTS = 200
const ATTACH_RETRY_MS = 10
const CTRL_BREAK_EVENT = 1

const kernel32 = koffi.load("kernel32.dll")
const consoleCodePage = kernel32.func("uint32 __stdcall GetConsoleCP()")
const attachConsole = kernel32.func("bool __stdcall AttachConsole(uint32 pid)")
const ControlHandler = koffi.proto("bool __stdcall ControlHandler(uint32 event)")
const setControlHandler = kernel32.func(
  "bool __stdcall SetConsoleCtrlHandler(ControlHandler *handler, bool add)"
)

const hasConsole = () => consoleCodePage() !== 0

/** @returns {Promise<void>} */
export async function joinWindowsConsole() {
  if (!hasConsole()) await joinNewConsole()
  if (!isatty(0)) surviveControlBreak()
}

const joinNewConsole = async () => {
  const holder = spawn(process.env.ComSpec ?? "cmd.exe", ["/d", "/c", "pause"], {
    stdio: ["pipe", "ignore", "ignore"],
    windowsHide: true
  })
  const exited = once(holder, "exit").catch(() => undefined)
  await attachTo(holder)
  holder.kill()
  await exited
}

const surviveControlBreak = () => {
  const handler = koffi.register(
    (/** @type {number} */ event) => event === CTRL_BREAK_EVENT,
    koffi.pointer(ControlHandler)
  )
  setControlHandler(handler, true)
  process.once("exit", () => setControlHandler(handler, false))
}

/** @param {import("node:child_process").ChildProcess} holder @returns {Promise<void>} */
const attachTo = async (holder) => {
  for (let attempt = 0; attempt < ATTACH_ATTEMPTS; attempt += 1) {
    if (holder.pid === undefined || holder.exitCode !== null) return
    if (attachConsole(holder.pid)) return
    await sleep(ATTACH_RETRY_MS)
  }
}
/* v8 ignore stop */
