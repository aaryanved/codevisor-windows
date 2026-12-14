import { join } from "node:path"

import { describe, expect, it } from "vitest"

import { fileChangeTitle } from "./diff-presentation.js"

describe("file change titles", () => {
  it("name the first file and count the others", () => {
    const edited = { path: join("/repo", "src", "app.ts") }

    expect(fileChangeTitle([edited], false)).toBe("Editing app.ts")
    expect(fileChangeTitle([edited, { path: "readme.md" }], true)).toBe("Edited app.ts +1 more")
    expect(fileChangeTitle([], true)).toBe("Edited files")
  })
})
