import { spawn } from "node:child_process"
import { once } from "node:events"
import {
  chmodSync,
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync
} from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { afterEach, describe, expect, it, onTestFinished } from "vitest"

import {
  bundledNode,
  defaultInstallFsOperations,
  installRuntime,
  planRestart,
  removePreviousRuntimes,
  resolveInstallRoot
} from "./self-update.js"

const temporaryRoots: Array<string> = []
const makeTemporaryRoot = (): string => {
  const root = mkdtempSync(join(tmpdir(), "codevisor-self-update-"))
  temporaryRoots.push(root)
  return root
}

const writeRuntime = (
  root: string,
  version: string,
  platform: NodeJS.Platform = process.platform
): void => {
  mkdirSync(join(root, "bin"), { recursive: true })
  writeFileSync(join(root, "VERSION"), `${version}\n`)
  writeFileSync(join(root, "main.js"), `// ${version}`)
  writeFileSync(bundledNode(root, platform), "#!/bin/sh\n")
}

const windowsInstall = () => {
  const root = makeTemporaryRoot()
  const install = join(root, "codevisor")
  mkdirSync(install)
  writeRuntime(install, "1.0.0", "win32")
  const update = (version: string, rename = defaultInstallFsOperations.rename) =>
    installRuntime({
      installRoot: install,
      platform: "win32",
      extract: (destination) => {
        writeRuntime(destination, version, "win32")
        return Promise.resolve()
      },
      fs: { ...defaultInstallFsOperations, rename }
    })
  return { root, install, update }
}

const replacedIn = (root: string) =>
  readdirSync(root).filter((entry) => entry.startsWith("codevisor.previous-"))

afterEach(() => {
  for (const root of temporaryRoots.splice(0)) {
    rmSync(root, { recursive: true, force: true })
  }
})

describe("resolveInstallRoot", () => {
  it("resolves the directory of a packaged runtime entrypoint", () => {
    const root = makeTemporaryRoot()
    const install = join(root, "codevisor")
    mkdirSync(install)
    writeRuntime(install, "1.0.0")

    expect(resolveInstallRoot(join(install, "main.js"))).toBe(install)
  })

  it("rejects entrypoints that are not packaged runtime roots", () => {
    const root = makeTemporaryRoot()
    const dist = join(root, "dist")
    mkdirSync(dist)
    writeFileSync(join(dist, "main.js"), "// dev")

    expect(resolveInstallRoot(join(dist, "main.js"))).toBeUndefined()
    expect(resolveInstallRoot(undefined)).toBeUndefined()
    expect(resolveInstallRoot("")).toBeUndefined()
  })
})

describe("planRestart", () => {
  it("uses the system manager for root processes under systemd", () => {
    expect(planRestart({ INVOCATION_ID: "abc123" }, 0)).toEqual({
      kind: "systemd",
      unit: "codevisor-server.service",
      userManager: false
    })
  })

  it("uses the user manager for non-root processes under systemd", () => {
    expect(planRestart({ INVOCATION_ID: "abc123" }, 1000)).toEqual({
      kind: "systemd",
      unit: "codevisor-server.service",
      userManager: true
    })
  })

  it("hands off directly outside systemd", () => {
    expect(planRestart({}, 0)).toEqual({ kind: "handoff" })
    expect(planRestart({ INVOCATION_ID: "" }, 0)).toEqual({ kind: "handoff" })
  })
})

describe("installRuntime", () => {
  it("swaps the extracted runtime into the install root and cleans up", async () => {
    const root = makeTemporaryRoot()
    const install = join(root, "codevisor")
    mkdirSync(install)
    writeRuntime(install, "1.0.0")

    await installRuntime({
      installRoot: install,
      platform: "linux",
      extract: (destination) => {
        writeRuntime(destination, "2.0.0", "linux")
        return Promise.resolve()
      }
    })

    expect(readFileSync(join(install, "VERSION"), "utf8")).toBe("2.0.0\n")
    expect(defaultInstallFsOperations.exists(`${install}.next`)).toBe(false)
    expect(defaultInstallFsOperations.exists(`${install}.previous`)).toBe(false)
  })

  it("keeps the replaced runtime on Windows until the new server removes it", async () => {
    const { root, install, update } = windowsInstall()

    await update("2.0.0")

    expect(readFileSync(join(install, "VERSION"), "utf8")).toBe("2.0.0\n")
    const [previous = ""] = replacedIn(root)
    expect(readFileSync(join(root, previous, "VERSION"), "utf8")).toBe("1.0.0\n")
    mkdirSync(join(root, "codevisor.previous-backup"))
    await removePreviousRuntimes(install)
    expect(readdirSync(root).toSorted()).toEqual(["codevisor", "codevisor.previous-backup"])
  })

  it("updates on Windows again while a program from an older version still runs", async () => {
    const { root, install, update } = windowsInstall()
    copyFileSync(process.execPath, bundledNode(install, "win32"))
    chmodSync(bundledNode(install, "win32"), 0o755)
    const program = spawn(bundledNode(install, "win32"), ["-e", "setInterval(() => {}, 1000)"], {
      stdio: "ignore"
    })
    const exited = once(program, "exit")
    onTestFinished(async () => {
      program.kill()
      await exited
    })
    await once(program, "spawn")

    await update("2.0.0")
    await update("3.0.0")

    expect(readFileSync(join(install, "VERSION"), "utf8")).toBe("3.0.0\n")
    expect(replacedIn(root)).toHaveLength(2)
    expect(program.exitCode).toBeNull()
    program.kill()
    await exited
    await removePreviousRuntimes(install)
    expect(readdirSync(root)).toEqual(["codevisor"])
  }, 30_000)

  it("waits on Windows for a file another program has open", async () => {
    const { install, update } = windowsInstall()
    let refusals = 2

    await update("2.0.0", (from, to) => {
      if (to === install && refusals > 0) {
        refusals -= 1
        throw Object.assign(new Error("in use"), { code: "EPERM" })
      }
      defaultInstallFsOperations.rename(from, to)
    })

    expect(refusals).toBe(0)
    expect(readFileSync(join(install, "VERSION"), "utf8")).toBe("2.0.0\n")
  })

  it("keeps the old install when the extracted runtime is incomplete", async () => {
    const root = makeTemporaryRoot()
    const install = join(root, "codevisor")
    mkdirSync(install)
    writeRuntime(install, "1.0.0")

    await expect(
      installRuntime({
        installRoot: install,
        extract: (destination) => {
          writeFileSync(join(destination, "main.js"), "// broken")
          return Promise.resolve()
        }
      })
    ).rejects.toThrow(/incomplete/)

    expect(readFileSync(join(install, "VERSION"), "utf8")).toBe("1.0.0\n")
    expect(defaultInstallFsOperations.exists(`${install}.next`)).toBe(false)
  })

  it("removes a partly extracted runtime when extraction fails", async () => {
    const root = makeTemporaryRoot()
    const install = join(root, "codevisor")
    mkdirSync(install)
    writeRuntime(install, "1.0.0")

    await expect(
      installRuntime({
        installRoot: install,
        extract: (destination) => {
          writeFileSync(join(destination, "main.js"), "// partial")
          return Promise.reject(new Error("ENOSPC: no space left on device"))
        }
      })
    ).rejects.toThrow("ENOSPC")

    expect(readFileSync(join(install, "VERSION"), "utf8")).toBe("1.0.0\n")
    expect(defaultInstallFsOperations.exists(`${install}.next`)).toBe(false)
  })

  it("restores the old install when the final rename fails", async () => {
    const root = makeTemporaryRoot()
    const install = join(root, "codevisor")
    mkdirSync(install)
    writeRuntime(install, "1.0.0")

    const renames: Array<[string, string]> = []
    await expect(
      installRuntime({
        installRoot: install,
        platform: "linux",
        extract: (destination) => {
          writeRuntime(destination, "2.0.0", "linux")
          return Promise.resolve()
        },
        fs: {
          ...defaultInstallFsOperations,
          rename: (from, to) => {
            renames.push([from, to])
            if (to === install && from === `${install}.next`) {
              throw new Error("disk went away")
            }
            defaultInstallFsOperations.rename(from, to)
          }
        }
      })
    ).rejects.toThrow("disk went away")

    expect(renames).toEqual([
      [install, `${install}.previous`],
      [`${install}.next`, install],
      [`${install}.previous`, install]
    ])
    expect(readFileSync(join(install, "VERSION"), "utf8")).toBe("1.0.0\n")
  })
})
