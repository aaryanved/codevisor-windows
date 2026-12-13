import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { describe, expect, it, onTestFinished } from "vitest"

import { makeOpenCodeLocator } from "./binary.js"

const versions: Record<string, string | undefined> = {
  "/opt/homebrew/bin/opencode": "1.18.31\n",
  "/home/me/.opencode/bin/opencode": "opencode v2.0.24\n",
  "/usr/local/bin/opencode": "opencode v2.1.0\n",
  "/broken/opencode": undefined,
  "/tie/opencode": "opencode v2.0.24"
}

const locate = (candidates: ReadonlyArray<string>) =>
  makeOpenCodeLocator({ candidates: () => candidates, readVersion: (path) => versions[path] })({})

describe("Which OpenCode runs", () => {
  it("runs the newest OpenCode, whatever order PATH lists them in", () => {
    expect(locate(["/opt/homebrew/bin/opencode", "/home/me/.opencode/bin/opencode"])).toBe(
      "/home/me/.opencode/bin/opencode"
    )
    expect(
      locate([
        "/usr/local/bin/opencode",
        "/opt/homebrew/bin/opencode",
        "/home/me/.opencode/bin/opencode"
      ])
    ).toBe("/usr/local/bin/opencode")
    expect(locate(["/home/me/.opencode/bin/opencode", "/tie/opencode"])).toBe(
      "/home/me/.opencode/bin/opencode"
    )
    expect(locate(["/opt/homebrew/bin/opencode", "/opt/homebrew/bin/opencode"])).toBe(
      "/opt/homebrew/bin/opencode"
    )
  })

  it("prefers any readable version, and has nothing without a binary", () => {
    expect(locate(["/broken/opencode", "/opt/homebrew/bin/opencode"])).toBe(
      "/opt/homebrew/bin/opencode"
    )
    expect(locate(["/opt/homebrew/bin/opencode", "/broken/opencode"])).toBe(
      "/opt/homebrew/bin/opencode"
    )
    expect(locate(["/broken/opencode"])).toBe("/broken/opencode")
    expect(locate([])).toBeUndefined()
  })

  it.runIf(process.platform === "win32")("finds the newest command file on a Windows PATH", () => {
    const root = mkdtempSync(join(tmpdir(), "codevisor-opencode-"))
    onTestFinished(() => rmSync(root, { force: true, recursive: true }))
    const install = (name: string, version: string): string => {
      const directory = join(root, name)
      mkdirSync(directory)
      writeFileSync(join(directory, "opencode"), "#!/bin/sh\n")
      writeFileSync(join(directory, "opencode.cmd"), `@echo ${version}\r\n`)
      return directory
    }
    const path = [install("older", "1.18.31"), install("newer", "2.1.0")].join(";")

    expect(makeOpenCodeLocator()({ PATH: path, USERPROFILE: root })).toBe(
      join(root, "newer", "opencode.cmd")
    )
  })
})
