import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rename,
  rm,
  stat,
  symlink,
  writeFile
} from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest"

import { linkShared, sharedNames } from "./shared-links.js"

vi.mock("node:fs/promises", { spy: true })

const actual = await vi.importActual<typeof import("node:fs/promises")>("node:fs/promises")

let own: string
let account: string

beforeEach(async () => {
  const root = await mkdtemp(join(tmpdir(), "codevisor-shared-links-"))
  onTestFinished(() => rm(root, { recursive: true, force: true }))
  own = join(root, "own")
  account = join(root, "account")
  await mkdir(join(own, "sessions"), { recursive: true })
  await mkdir(account)
})

const failure = (code: string) => Object.assign(new Error(code), { code })
const inAccount = (name: string): Promise<string | undefined> =>
  readFile(join(account, name), "utf8").catch(() => undefined)
const writeOwn = (name: string, content: string) => writeFile(join(own, name), content)
const share = (name: string, platform: NodeJS.Platform = "win32") =>
  linkShared(join(own, name), join(account, name), platform)
const shareAll = async () => {
  for (const name of await sharedNames(own, account, "win32")) await share(name)
}

describe("sharing the user's files with an account on Windows", () => {
  it("shares a folder both ways, and only unlinks it with the account", async () => {
    await share("sessions")
    await share("sessions")
    await writeFile(join(account, "sessions", "one.jsonl"), "chat")
    expect(await readFile(join(own, "sessions", "one.jsonl"), "utf8")).toBe("chat")

    await rm(account, { recursive: true })
    expect(await readFile(join(own, "sessions", "one.jsonl"), "utf8")).toBe("chat")
  })

  it("follows a file the user makes, changes, deletes and makes again", async () => {
    await share("config.toml")
    expect(await inAccount("config.toml")).toBeUndefined()
    for (const content of ["first", "second"]) {
      await writeOwn("config.toml", content)
      await shareAll()
      expect(await inAccount("config.toml")).toBe(content)
    }

    const copied = await stat(join(account, "config.toml"), { bigint: true })
    await shareAll()
    const kept = await stat(join(account, "config.toml"), { bigint: true })
    expect(kept.ino).toBe(copied.ino)

    await rm(join(own, "config.toml"))
    await shareAll()
    expect(await readdir(account)).toEqual(["sessions"])

    await writeOwn("config.toml", "third")
    await shareAll()
    expect(await inAccount("config.toml")).toBe("third")
  })

  it("keeps what the account wrote, whatever the user does to their file", async () => {
    await writeFile(join(account, "trust.json"), "the account's")
    await writeOwn("trust.json", "mine")
    await writeOwn("models.json", "mine")
    await shareAll()
    expect(await inAccount("trust.json")).toBe("the account's")

    await writeFile(join(account, "models.json"), "changed here")
    expect(await readFile(join(own, "models.json"), "utf8")).toBe("mine")
    await writeOwn("models.json", "mine again")
    await shareAll()
    expect(await inAccount("models.json")).toBe("changed here")

    await rm(join(own, "trust.json"))
    await rm(join(own, "models.json"))
    await shareAll()
    expect(await inAccount("trust.json")).toBe("the account's")
    expect(await inAccount("models.json")).toBe("changed here")
  })

  it("keeps a file the account writes while the user's is being copied", async () => {
    onTestFinished(() => {
      vi.mocked(writeFile).mockRestore()
    })
    for (const mine of ["first", "second"]) {
      await rm(account, { recursive: true })
      await mkdir(account)
      await writeOwn("trust.json", "before")
      if (mine === "second") await share("trust.json")
      await writeOwn("trust.json", mine)
      vi.mocked(writeFile).mockImplementation(async (path, content, options) => {
        if (Buffer.isBuffer(content)) {
          await actual.writeFile(join(account, "trust.json"), "the account's")
        }
        await actual.writeFile(path, content, options)
      })
      await share("trust.json")
      vi.mocked(writeFile).mockRestore()
      expect(await inAccount("trust.json")).toBe("the account's")

      await writeOwn("trust.json", "mine again")
      await share("trust.json")
      expect(await inAccount("trust.json")).toBe("the account's")
    }
  })

  it("keeps a change the account makes back to an earlier version", async () => {
    for (const content of ["{}", '{"a":1}']) {
      await writeOwn("trust.json", content)
      await share("trust.json")
    }
    await writeFile(join(account, "trust.json"), "{}")
    await writeOwn("trust.json", '{"a":2}')
    await share("trust.json")
    expect(await inAccount("trust.json")).toBe("{}")
  })

  it("replaces a file with a folder when the user does", async () => {
    await writeOwn("skills", "a file")
    await share("skills")
    await rm(join(own, "skills"))
    await mkdir(join(own, "skills", "review"), { recursive: true })
    await share("skills")
    expect(await readdir(join(account, "skills"))).toEqual(["review"])
  })

  it("keeps the old copy while a program holds it, then catches up", async () => {
    await writeOwn("AGENTS.md", "first")
    await share("AGENTS.md")
    const before = await readdir(account)
    await writeOwn("AGENTS.md", "second")
    vi.mocked(rename).mockImplementation(async (from, to) => {
      if (to === join(account, "AGENTS.md")) throw failure("EBUSY")
      await actual.rename(from, to)
    })
    await share("AGENTS.md")
    vi.mocked(rename).mockRestore()
    expect(await inAccount("AGENTS.md")).toBe("first")
    expect(await readdir(account)).toEqual(before)

    await share("AGENTS.md")
    expect(await inAccount("AGENTS.md")).toBe("second")
  })

  it("catches up when the copy can't be read for a moment", async () => {
    await writeOwn("AGENTS.md", "first")
    await share("AGENTS.md")
    await writeOwn("AGENTS.md", "second")
    let reads = 0
    vi.mocked(readFile).mockImplementation((path, options) => {
      if (path === join(account, "AGENTS.md") && ++reads === 2) {
        return Promise.reject(failure("EBUSY"))
      }
      return actual.readFile(path, options)
    })
    await share("AGENTS.md")
    vi.mocked(readFile).mockRestore()
    expect(await inAccount("AGENTS.md")).toBe("first")

    await share("AGENTS.md")
    expect(await inAccount("AGENTS.md")).toBe("second")
  })

  it("reports a file it can't copy", async () => {
    await writeOwn("AGENTS.md", "first")
    vi.mocked(writeFile).mockRejectedValueOnce(failure("ENOSPC"))
    await expect(share("AGENTS.md")).rejects.toMatchObject({ code: "ENOSPC" })
  })

  it("finds the copies left when the user's whole folder is gone", async () => {
    await writeOwn("AGENTS.md", "first")
    await share("AGENTS.md")
    await rm(own, { recursive: true })
    expect(await sharedNames(own, account, "win32")).toEqual(["AGENTS.md"])
    await shareAll()
    expect(await readdir(account)).toEqual([])
  })
})

describe("sharing the user's files with an account elsewhere", () => {
  it("makes symlinks, leaving whatever is already there", async () => {
    onTestFinished(() => {
      vi.mocked(symlink).mockRestore()
    })
    vi.mocked(symlink).mockResolvedValueOnce(undefined)
    await share("settings.json", "linux")
    expect(symlink).toHaveBeenLastCalledWith(
      join(own, "settings.json"),
      join(account, "settings.json")
    )
    vi.mocked(symlink).mockRejectedValueOnce(failure("EEXIST"))
    await share("settings.json", "linux")
    vi.mocked(symlink).mockRejectedValueOnce(failure("EACCES"))
    await expect(share("settings.json", "linux")).rejects.toMatchObject({ code: "EACCES" })
  })

  it("names only what the user has, and fails when their folder is missing", async () => {
    await writeFile(join(account, "trust.json"), "the account's")
    expect(await sharedNames(own, account, "linux")).toEqual(["sessions"])
    await expect(sharedNames(join(own, "none"), account, "linux")).rejects.toMatchObject({
      code: "ENOENT"
    })
  })
})
