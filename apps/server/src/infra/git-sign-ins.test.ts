import { existsSync, mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { makeGitHosts, type GitHost } from "@codevisor/git-hosts"
import { expect, it, onTestFinished } from "vitest"

import { applyGitSignIn } from "./git-sign-ins.js"

it.runIf(process.platform === "win32")(
  "signs in with a copied token on Windows without linking the CLI into the home folder",
  async () => {
    const home = mkdtempSync(join(tmpdir(), "codevisor-git-sign-in-"))
    onTestFinished(() => rmSync(home, { force: true, recursive: true }))
    const hosts = makeGitHosts()
    const gitHost: GitHost = {
      ...hosts.github,
      detect: async () => ({ path: join(home, "tools", "bin", "gh.exe"), version: "9.1.0" }),
      signInWithToken: async () => ({ signedIn: true }),
      setUpGitCredentials: async () => undefined,
      authStatus: async () => ({ cliInstalled: true, signedIn: true, account: "octocat" })
    }

    const applied = await applyGitSignIn(
      { ...hosts, forHost: () => gitHost },
      { host: "github.com", token: "copied" },
      { HOME: home }
    )

    expect(applied).toEqual({ host: "github.com", signedIn: true, account: "octocat" })
    expect(existsSync(join(home, ".local"))).toBe(false)
  }
)
