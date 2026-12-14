import { lstat, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { basename, join } from "node:path"

import { expect, it, onTestFinished, vi } from "vitest"

import { moveItem } from "./folders.js"

vi.mock("node:fs/promises", { spy: true })

const actual = await vi.importActual<typeof import("node:fs/promises")>("node:fs/promises")

const ids: Record<string, bigint> = {
  "draft.txt": 56_294_995_343_103_830n,
  "final.txt": 56_294_995_343_103_831n
}

it("won't rename over a file whose id differs only past a number's precision", async () => {
  const root = await mkdtemp(join(tmpdir(), "codevisor-rename-"))
  onTestFinished(() => rm(root, { recursive: true, force: true }))
  const [draft, final] = [join(root, "draft.txt"), join(root, "final.txt")]
  await writeFile(draft, "draft")
  await writeFile(final, "final")
  vi.mocked(lstat).mockImplementation(async (path, options) => {
    const info = await actual.lstat(path, options)
    const id = ids[basename(String(path))]!
    return Object.assign(info, { ino: options?.bigint === true ? id : Number(id) })
  })

  await expect(moveItem(draft, final)).rejects.toMatchObject({ code: "name_taken" })
  expect(await readFile(final, "utf8")).toBe("final")
})
