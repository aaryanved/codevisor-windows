import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"

import { describe, expect, it, onTestFinished } from "vitest"

import { downloadedChromiumPath, windowsBrowserCandidates } from "./browser-chromium.js"

const programIn = (root: string): string => {
  if (process.platform === "win32") return join(root, "chrome-win64", "chrome.exe")
  if (process.platform === "linux") return join(root, "chrome-linux64", "chrome")
  return join(root, "chrome-mac", "Chromium.app", "Contents", "MacOS", "Chromium")
}

describe("the managed browser", () => {
  it("is Chrome on Windows, wherever it's installed, and Edge without it", () => {
    const env = { ProgramFiles: "/programs", "ProgramFiles(x86)": "/programs-x86" }

    expect(windowsBrowserCandidates(env)).toEqual([
      join("/programs", "Google", "Chrome", "Application", "chrome.exe"),
      join("/programs-x86", "Google", "Chrome", "Application", "chrome.exe"),
      join("/programs", "Microsoft", "Edge", "Application", "msedge.exe"),
      join("/programs-x86", "Microsoft", "Edge", "Application", "msedge.exe")
    ])
  })

  it("is found where this platform's download puts it, newest first", () => {
    const browsers = mkdtempSync(join(tmpdir(), "codevisor-browsers-"))
    onTestFinished(() => rmSync(browsers, { force: true, recursive: true }))
    const [older, newer] = ["chromium-1200", "chromium-1300"].map((name) =>
      programIn(join(browsers, name))
    )
    for (const program of [older!, newer!]) {
      mkdirSync(dirname(program), { recursive: true })
      writeFileSync(program, "")
    }

    expect(downloadedChromiumPath(browsers)).toBe(newer)
  })
})
