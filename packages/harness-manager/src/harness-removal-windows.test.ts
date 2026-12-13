import { mkdirSync, mkdtempSync, realpathSync, symlinkSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"

import type { HarnessDefinition } from "@codevisor/agent-runtime"
import { afterEach, describe, expect, it } from "vitest"

import {
  agentsStub,
  cleanupLifecycleTests,
  directories,
  fakeSpawner,
  fakeTerminal,
  harness,
  installableDefinition,
  makeBinDir,
  makeDb
} from "./harness-lifecycle-test-support.js"
import type { HarnessLifecycleManagerConfig } from "./harness-lifecycle-types.js"
import { makeHarnessLifecycleManager } from "./harness-lifecycle.js"

afterEach(cleanupLifecycleTests)

const npm = "C:\\Users\\Dev One\\AppData\\Roaming\\npm"
const script = `${npm}\\node_modules\\fake-cli\\bin\\cli.js`

const npmCommandFile = (target: string): string =>
  [
    "@ECHO off",
    "GOTO start",
    ":find_dp0",
    "SET dp0=%~dp0",
    "EXIT /b",
    ":start",
    "SETLOCAL",
    "CALL :find_dp0",
    "",
    'IF EXIST "%dp0%\\node.exe" (',
    '  SET "_prog=%dp0%\\node.exe"',
    ") ELSE (",
    '  SET "_prog=node"',
    "  SET PATHEXT=%PATHEXT:;.JS;=;%",
    ")",
    "",
    `endLocal & goto #_undefined_# 2>NUL || title %COMSPEC% & "%_prog%"  "%dp0%\\${target}" %*`,
    ""
  ].join("\r\n")

const managerFor = async (
  path: string,
  target: string,
  overrides: Partial<HarnessLifecycleManagerConfig> = {},
  definition: HarnessDefinition = installableDefinition
) => {
  const spawner = fakeSpawner()
  const lifecycle = makeHarnessLifecycleManager({
    agents: agentsStub([definition], [harness(definition.id, path, "1.0.0")]),
    db: await makeDb(),
    home: "C:\\Users\\Dev One",
    platform: "win32",
    realpath: (value) => (value === path ? target : value),
    resolveEnv: async () => ({ PATH: makeBinDir(["npm"]) }),
    spawnShell: spawner.spawnShell,
    terminal: fakeTerminal().terminal,
    ...overrides
  })
  return { lifecycle, ...spawner }
}

describe("updating and uninstalling an agent on Windows", () => {
  it("removes an npm install from the folder its command file is in", async () => {
    const { lifecycle, spawns } = await managerFor(`${npm}\\fake-cli.cmd`, script)
    await lifecycle.beginUninstall("fake-cli")
    expect(spawns[0]?.command).toMatch(/^"[^"]+" "uninstall" "--global" "--ignore-scripts" /)
    expect(spawns[0]?.command).toContain(`"--prefix" "${npm}" "fake-cli"`)
  })

  it.runIf(process.platform === "win32")(
    "finds the package behind npm's command file through a linked folder",
    async () => {
      const prefix = realpathSync(mkdtempSync(join(tmpdir(), "codevisor npm-")))
      directories.push(prefix)
      const installed = join(prefix, "node_modules", "fake-cli", "bin", "cli.js")
      mkdirSync(dirname(installed), { recursive: true })
      writeFileSync(installed, "")
      const linked = `${prefix}-linked`
      symlinkSync(prefix, linked, "junction")
      directories.push(linked)
      const path = join(linked, "fake-cli.cmd")
      writeFileSync(path, npmCommandFile("node_modules\\fake-cli\\bin\\cli.js"))
      const spawner = fakeSpawner()
      const lifecycle = makeHarnessLifecycleManager({
        agents: agentsStub([installableDefinition], [harness("fake-cli", path, "1.0.0")]),
        db: await makeDb(),
        resolveEnv: async () => ({ PATH: makeBinDir(["npm"]) }),
        spawnShell: spawner.spawnShell,
        terminal: fakeTerminal().terminal
      })
      await lifecycle.beginUninstall("fake-cli")
      expect(spawner.spawns[0]?.command).toContain(`"--prefix" "${prefix}" "fake-cli"`)
    }
  )

  it("leaves a package that belongs to a project alone", async () => {
    const project = "C:\\work\\app\\node_modules"
    const path = `${project}\\.bin\\fake-cli.cmd`
    const { lifecycle, spawns } = await managerFor(path, `${project}\\fake-cli\\bin\\cli.js`)
    await expect(lifecycle.beginUninstall("fake-cli")).rejects.toThrow("original installer")
    expect(spawns).toEqual([])
  })

  it("updates an agent with its own command when its path has a space", async () => {
    const { lifecycle, spawned, spawns } = await managerFor(`${npm}\\fake-cli.cmd`, script)
    void lifecycle.applyUpdate("fake-cli")
    await spawned
    expect(spawns[0]?.command).toBe(`"${npm}\\fake-cli.cmd" "update"`)
  })

  it("replaces the npm package an agent was renamed from", async () => {
    const renamed: HarnessDefinition = {
      ...installableDefinition,
      installMethods: [{ kind: "npm", packageName: "new-cli" }],
      update: {
        replaces: { npm: "fake-cli" },
        sources: [
          {
            apply: { kind: "reinstall" },
            check: { kind: "npm", packageName: "new-cli" },
            when: "npm"
          }
        ]
      }
    }
    const path = `${npm}\\fake-cli.cmd`
    const { lifecycle, spawned, spawns } = await managerFor(path, script, {}, renamed)
    void lifecycle.applyUpdate("fake-cli")
    await spawned
    expect(spawns[0]?.command).toBe("npm uninstall -g fake-cli && npm install -g new-cli")
  })
})
