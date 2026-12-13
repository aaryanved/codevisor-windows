import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { text } from "node:stream/consumers"

import { describe, expect, it, onTestFinished } from "vitest"

import { claudeExecutable } from "./claude-executable.js"

describe("how Claude is started", () => {
  it("leaves a program for the SDK to start", () => {
    expect(claudeExecutable("/bin/claude")).toEqual({ pathToClaudeCodeExecutable: "/bin/claude" })
  })

  it.runIf(process.platform === "win32")("starts a command file the SDK can't", async () => {
    const directory = mkdtempSync(join(tmpdir(), "codevisor-claude-"))
    onTestFinished(() => rmSync(directory, { force: true, recursive: true }))
    const script = join(directory, "claude.mjs")
    const path = join(directory, "claude.cmd")
    writeFileSync(script, "process.stdout.write(JSON.stringify(process.argv.slice(2)))")
    writeFileSync(path, `@echo off\r\n"${process.execPath}" "${script}" %*\r\n`)
    const args = ["--settings", '{"model":"a & b","path":"%PATH%"}']

    const { pathToClaudeCodeExecutable, spawnClaudeCodeProcess } = claudeExecutable(path)
    expect(pathToClaudeCodeExecutable).toBe(path)
    const child = spawnClaudeCodeProcess?.({
      command: path,
      args,
      cwd: directory,
      env: process.env,
      signal: new AbortController().signal
    })
    expect(child).toBeDefined()
    if (child === undefined) return
    const exited = new Promise((resolve) => child.once("exit", resolve))
    expect(JSON.parse(await text(child.stdout))).toEqual(args)
    expect(await exited).toBe(0)
  })
})
