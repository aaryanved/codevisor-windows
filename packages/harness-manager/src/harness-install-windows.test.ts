import { harnessCatalog, type HarnessDefinition } from "@codevisor/agent-runtime"
import { afterEach, describe, expect, it } from "vitest"

import { defaultSpawnShell } from "./harness-lifecycle-support.js"
import {
  agentsStub,
  cleanupLifecycleTests,
  fakeSpawner,
  fakeTerminal,
  harness,
  installableDefinition,
  installMethodsFor,
  makeDb
} from "./harness-lifecycle-test-support.js"
import { makeHarnessLifecycleManager } from "./harness-lifecycle.js"

afterEach(cleanupLifecycleTests)

const methodsOn = async (platform: NodeJS.Platform, id: string) => {
  const lifecycle = makeHarnessLifecycleManager({
    agents: agentsStub(harnessCatalog, []),
    db: await makeDb(),
    platform,
    resolveEnv: async () => ({ PATH: "" })
  })
  return (await installMethodsFor(lifecycle, id)).map((method) => method.kind)
}

const runCommand = (command: string) =>
  new Promise<{ readonly code: number | undefined; readonly output: string }>((resolve) => {
    const child = defaultSpawnShell(command, process.env)
    let output = ""
    child.onOutput((data) => {
      output += data
    })
    child.onExit((code) => resolve({ code, output }))
  })

describe("installing an agent on Windows", () => {
  it("offers only the methods that run there", async () => {
    expect(await methodsOn("win32", "codex")).toEqual(["npm"])
    expect(await methodsOn("win32", "openhands")).toEqual(["uv"])
    expect(await methodsOn("win32", "cursor")).toEqual([])
    expect(await methodsOn("linux", "codex")).toEqual(["brew", "curl", "npm"])
    expect(await methodsOn("darwin", "cursor")).toEqual(["curl"])
  })

  it("doesn't update an agent with a script made for macOS and Linux", async () => {
    const definition: HarnessDefinition = {
      ...installableDefinition,
      installMethods: [{ command: "curl -fsSL https://fake.test | sh", kind: "curl" }],
      update: {
        sources: [
          {
            apply: { kind: "reinstall" },
            check: { kind: "npm", packageName: "fake-cli" },
            when: "any"
          }
        ]
      }
    }
    const { spawnShell, spawns } = fakeSpawner()
    const lifecycle = makeHarnessLifecycleManager({
      agents: agentsStub([definition], [harness("fake-cli", "/Users/dev/.local/bin/fake-cli")]),
      db: await makeDb(),
      home: "/Users/dev",
      platform: "win32",
      realpath: (path) => path,
      resolveEnv: async () => ({}),
      spawnShell,
      terminal: fakeTerminal().terminal
    })

    await expect(lifecycle.applyUpdate("fake-cli")).resolves.toBe(false)
    expect(spawns).toEqual([])
  })

  it.runIf(process.platform === "win32")(
    "runs a command and reports its output and result",
    async () => {
      expect(await runCommand(`echo "one two"&& exit /b 3`)).toEqual({
        code: 3,
        output: '"one two"\r\n'
      })
      const npm = await runCommand("npm --version && npm --version")
      expect(npm.code).toBe(0)
      expect(npm.output).toMatch(/^\d+\.\d+\.\d+\n\d+\.\d+\.\d+\n$/)
    },
    60_000
  )
})
