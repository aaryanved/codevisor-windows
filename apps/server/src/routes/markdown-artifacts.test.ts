import { homedir, tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { pathToFileURL } from "node:url"

import { describe, expect, it } from "vitest"

import { localArtifactPath, markdownFileReferences } from "./markdown-artifacts.js"

describe("Markdown artifact paths", () => {
  it("resolves local URLs and home paths without guessing a relative working directory", () => {
    const screenshot = join(tmpdir(), "screen shot.png")
    expect(localArtifactPath(pathToFileURL(screenshot).href, undefined)).toBe(screenshot)
    expect(localArtifactPath("~/Pictures/shot.png", undefined)).toBe(
      resolve(homedir(), "Pictures/shot.png")
    )
    expect(localArtifactPath("/tmp/shot.png", undefined)).toBe("/tmp/shot.png")
    expect(localArtifactPath("./shot.png", undefined)).toBeUndefined()
    expect(localArtifactPath("./shot%broken.png", "/tmp")).toBeUndefined()
    expect(localArtifactPath("file://remote-host/shot.png", "/tmp")).toBeUndefined()
  })

  it.runIf(process.platform === "win32")("tells Windows drives apart from URL schemes", () => {
    expect(localArtifactPath("C:\\shots\\one.png", undefined)).toBe("C:\\shots\\one.png")
    expect(localArtifactPath("C:/shots/screen%20shot.png", undefined)).toBe(
      "C:/shots/screen shot.png"
    )
    expect(localArtifactPath("https://example.com/one.png", "C:\\shots")).toBeUndefined()
    expect(localArtifactPath("mailto:me@example.com", "C:\\shots")).toBeUndefined()
  })

  it
    .runIf(process.platform === "win32")
    .each([
      "file://remote-host/share/one.png",
      "\\\\remote-host\\share\\one.png",
      "%5C%5Cremote-host%5Cshare%5Cone.png",
      "/\\remote-host/share/one.png",
      "\\/remote-host/share/one.png",
      "%2F%2Fremote-host%2Fshare%2Fone.png",
      "~///remote-host/share/one.png"
    ])("never reaches for another machine's share on Windows: %s", (target) => {
    expect(localArtifactPath(target, "C:\\shots")).toBeUndefined()
  })

  it.each([
    "``literal ` ![Hidden](./hidden.png)`` ![Visible](./visible.png)",
    "`literal ``![Hidden](./hidden.png)`` after` ![Visible](./visible.png)",
    "`unclosed ![Visible](./visible.png)",
    "`unclosed\n~~~\n` ![Hidden](./hidden.png)\n~~~\n![Visible](./visible.png)",
    "```invalid`info\n![Visible](./visible.png)",
    "\\`![Visible](./visible.png)"
  ])("keeps code spans and unmatched backticks literal: %s", (markdown) => {
    const references = markdownFileReferences(markdown)
    expect(references.map((reference) => reference.target)).toEqual(["./visible.png"])
    for (const reference of references)
      expect(markdown.slice(reference.start, reference.end)).toBe(reference.target)
  })
})
