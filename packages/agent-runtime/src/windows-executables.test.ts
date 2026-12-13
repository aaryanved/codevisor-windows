import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { describe, expect, it, onTestFinished } from "vitest"

import { locateExecutableOnPath } from "./executable-locator.js"
import { locateWindowsExecutable } from "./windows-executables.js"

const files = new Set([
  "C:\\Users\\me\\.local\\bin\\claude.exe",
  "C:\\Users\\me\\AppData\\Roaming\\npm\\codex.cmd",
  "C:\\Users\\me\\AppData\\Roaming\\npm\\codex",
  "C:\\Program Files\\nodejs\\node.exe",
  "C:\\Tools\\agent.exe",
  "C:\\Tools\\legacy.com",
  "C:\\Tools\\script",
  "C:\\Tools\\tool.bat",
  "C:\\Later\\tool.exe",
  "C:\\Tools\\both.cmd",
  "C:\\Tools\\both.exe"
])
const isFile = (path: string): boolean => files.has(path)

const userPath =
  'C:\\Windows\\System32;"C:\\Program Files\\nodejs\\";;C:\\Users\\me\\AppData\\Roaming\\npm; C:\\Users\\me\\.local\\bin'

describe("finding an executable on Windows", () => {
  it.each([
    ["claude", { Path: userPath }, "C:\\Users\\me\\.local\\bin\\claude.exe"],
    ["node", { Path: userPath }, "C:\\Program Files\\nodejs\\node.exe"],
    ["node.exe", { Path: userPath }, "C:\\Program Files\\nodejs\\node.exe"],
    ["codex", { Path: userPath }, "C:\\Users\\me\\AppData\\Roaming\\npm\\codex.cmd"],
    ["tool", { Path: "C:\\Tools;C:\\Later" }, "C:\\Tools\\tool.bat"],
    ["both", { Path: "C:\\Tools" }, "C:\\Tools\\both.exe"],
    ["claude", { PATH: "C:\\Windows", Path: userPath }, undefined],
    ["claude", { Path: "C:\\Windows", PATH: userPath }, "C:\\Users\\me\\.local\\bin\\claude.exe"],
    [
      "~/.local/bin/claude",
      { USERPROFILE: "C:\\Users\\me" },
      "C:\\Users\\me\\.local\\bin\\claude.exe"
    ],
    ["~/.local/bin/claude", { HOME: "C:\\Users\\me" }, "C:\\Users\\me\\.local\\bin\\claude.exe"],
    [
      "~/.local/bin/claude",
      { USERPROFILE: "", HOME: "C:\\Users\\me" },
      "C:\\Users\\me\\.local\\bin\\claude.exe"
    ],
    ["~/.local/bin/claude", { USERPROFILE: "" }, undefined],
    ["C:\\Tools\\agent", {}, "C:\\Tools\\agent.exe"],
    ["C:\\Tools\\agent.exe", {}, "C:\\Tools\\agent.exe"],
    ["C:\\Tools\\legacy", {}, "C:\\Tools\\legacy.com"],
    ["C:\\Tools\\script", {}, undefined],
    ["/Applications/Codex.app/Contents/Resources/codex", {}, undefined],
    ["claude", { Path: "" }, undefined],
    ["claude", {}, undefined]
  ])("finds %s with %o at %s", (name, env, expected) => {
    expect(locateWindowsExecutable(name, env, isFile)).toBe(expected)
  })

  it.runIf(process.platform === "win32")("finds a real program on the PATH", () => {
    const directory = mkdtempSync(join(tmpdir(), "codevisor-locate-"))
    onTestFinished(() => rmSync(directory, { force: true, recursive: true }))
    writeFileSync(join(directory, "agent.exe"), "")
    writeFileSync(join(directory, "shim.cmd"), "@echo off\r\n")

    expect(locateExecutableOnPath("agent", { PATH: directory })).toBe(join(directory, "agent.exe"))
    expect(locateExecutableOnPath("shim", { PATH: directory })).toBe(join(directory, "shim.cmd"))
    expect(locateExecutableOnPath("missing", { PATH: directory })).toBeUndefined()
  })
})
