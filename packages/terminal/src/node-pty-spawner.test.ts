import { Effect } from "effect"
import { expect, it } from "vitest"

import { nodePtySpawner } from "./node-pty-spawner.js"

const runInPty = async (script: string) => {
  const exited = Promise.withResolvers<number | undefined>()
  const pty = await Effect.runPromise(
    nodePtySpawner.spawn(
      {
        sessionId: "pty",
        shell: process.execPath,
        args: ["-e", script],
        cwd: process.cwd(),
        env: { SystemRoot: process.env.SystemRoot ?? "" },
        cols: 80,
        rows: 24
      },
      { onOutput: () => undefined, onExit: exited.resolve }
    )
  )
  return { pty, exited: exited.promise }
}

it("ignores resize and input once the pty's shell has exited", async () => {
  const { pty, exited } = await runInPty("process.exit(3)")
  expect(await exited).toBe(3)
  expect(() => pty.resize(100, 30)).not.toThrow()
  expect(() => pty.write("late input")).not.toThrow()
})

it("ends the pty's shell when it hangs up", async () => {
  const { pty, exited } = await runInPty("setInterval(() => {}, 1000)")
  expect(() => pty.hangUp?.()).not.toThrow()
  await exited
})
