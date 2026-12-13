import { describe, expect, it } from "vitest"

import { harnessCatalog } from "./harness-catalog.js"
import { installHintOn } from "./install-hint.js"

const hintFor = (id: string, platform: NodeJS.Platform) => {
  const definition = harnessCatalog.find((candidate) => candidate.id === id)
  if (definition === undefined) throw new Error(`Missing catalog entry: ${id}`)
  return installHintOn(platform, definition)
}

describe("how to install an agent by hand", () => {
  it("keeps the catalog's hint on macOS and Linux", () => {
    for (const definition of harnessCatalog) {
      expect(installHintOn("darwin", definition)).toBe(definition.installHint)
      expect(installHintOn("linux", definition)).toBe(definition.installHint)
    }
  })

  it("names a command that runs on Windows, or none", () => {
    expect(hintFor("claude-code", "win32")).toBe("npm install -g @anthropic-ai/claude-code")
    expect(hintFor("cursor", "win32")).toBe("irm 'https://cursor.com/install?win32=true' | iex")
    expect(hintFor("pi", "win32")).toBe("npm install -g @earendil-works/pi-coding-agent")
    for (const definition of harnessCatalog) {
      expect(installHintOn("win32", definition) ?? "").not.toMatch(/^curl /)
    }
    const scriptOnly = {
      id: "tool",
      name: "Tool",
      symbolName: "terminal",
      detectBinaries: ["tool"],
      provider: "acp" as const,
      installHint: "curl -fsSL https://tool.test/install.sh | sh"
    }
    expect(installHintOn("win32", scriptOnly)).toBeUndefined()
    expect(
      installHintOn("win32", {
        ...scriptOnly,
        installMethods: [{ kind: "npm", packageName: "tool-cli" }]
      })
    ).toBe("npm install -g tool-cli")
  })
})
