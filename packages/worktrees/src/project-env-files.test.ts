import { execFileSync } from "node:child_process"
import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"

import { describe, expect, it } from "vitest"

import { makeGitRepo } from "./git-test-support.js"
import {
  folderSetupSource,
  isSafeRelativePath,
  readEnvFiles,
  writeEnvFiles
} from "./project-env-files.js"

describe("a project's env files", () => {
  it("are listed, read and written by the same path on every platform", async () => {
    const { repo } = makeGitRepo()
    mkdirSync(join(repo, "apps", "web"), { recursive: true })
    writeFileSync(join(repo, "apps", "web", "package.json"), "{}")
    execFileSync("git", ["add", "."], { cwd: repo })
    writeFileSync(join(repo, "apps", "web", ".env"), "TOKEN=1")
    const copy = makeGitRepo().repo

    const { envFiles } = await folderSetupSource(repo)
    const files = await readEnvFiles(
      repo,
      envFiles.map((file) => file.path)
    )
    await writeEnvFiles(copy, files)

    expect(files).toEqual([{ path: "apps/web/.env", contents: "TOKEN=1" }])
    expect(readFileSync(join(copy, "apps", "web", ".env"), "utf8")).toBe("TOKEN=1")
  })

  it("come with the project's place in the home folder", async () => {
    const source = await folderSetupSource(join(homedir(), "code", "widget"))

    expect(source.homeRelativePath).toBe("code/widget")
  })

  it("can't be placed outside the project", () => {
    const paths = ["apps/web/.env", "../.env", "apps/../../.env", "/etc/.env", "", "./.env"]

    expect(paths.map(isSafeRelativePath)).toEqual([true, false, false, false, false, false])
  })

  it
    .runIf(process.platform === "win32")
    .each([
      "..\\.env",
      "apps\\..\\..\\.env",
      "apps/..\\..\\.env",
      "C:\\.env",
      "C:.env",
      "C:../.env",
      ".env.local:hidden",
      "\\.env",
      "\\\\host\\share\\.env"
    ])("can't leave the project through a Windows path: %s", (path) => {
    expect(isSafeRelativePath(path)).toBe(false)
  })
})
