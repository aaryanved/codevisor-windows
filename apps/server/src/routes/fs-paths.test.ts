import { join, parse } from "node:path"

import { describe, expect, it } from "vitest"

import { expandFsPath, isRootFolder, isRootOrHomeFolder } from "./fs-paths.js"

const root = parse(process.cwd()).root
const home = join(root, "Users", "Me")

describe("the folders a machine keeps", () => {
  it("are its root and its user's home, not what's inside or beside them", () => {
    expect(isRootFolder(root)).toBe(true)
    expect(isRootFolder(home)).toBe(false)

    const kept = [root, home, join(home, "code"), `${home}2`].map((path) =>
      isRootOrHomeFolder(path, home)
    )
    expect(kept).toEqual([true, true, false, false])
  })

  it.runIf(process.platform === "win32")(
    "include a home written in another case on Windows",
    () => {
      expect(isRootOrHomeFolder("c:\\users\\me", "C:\\Users\\Me")).toBe(true)
      expect(isRootOrHomeFolder("D:\\Users\\Me", "C:\\Users\\Me")).toBe(false)
    }
  )

  it
    .runIf(process.platform === "win32")
    .each(["\\\\?\\C:\\Users\\Me", "\\\\.\\C:\\Users\\Me", "//?/C:/Users/Me"])(
    "can't be reached as a device path on Windows: %s",
    async (path) => {
      const files = { homeDirectory: async () => home }
      await expect(expandFsPath(files, path)).rejects.toMatchObject({ status: 400 })
    }
  )
})
