import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import {
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rename,
  rm,
  symlink,
  writeFile
} from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import test from "node:test"
import { fileURLToPath } from "node:url"

const script = fileURLToPath(new URL("./copy-package-links.mjs", import.meta.url))

const manifest = (name, exports) =>
  JSON.stringify({ name: `@codevisor/${name}`, type: "module", exports })
const compiled = (file) => ({ types: `./dist/${file}.d.ts`, import: `./dist/${file}.js` })

const files = {
  "package.json": JSON.stringify({ type: "module" }),
  "main.js": `import { tool } from "@codevisor/tools"
import { tool as again } from "@codevisor/tools/extra"
import { region } from "@codevisor/plugin-hosts/nested/regions"
const notes = import.meta.resolve("@codevisor/tools/notes.txt")
const guide = import.meta.resolve("@codevisor/tools/guides/start.md")
console.log(JSON.stringify({ same: tool === again, home: tool.home, region, notes, guide }))
`,
  "packages/tools/package.json": manifest("tools", {
    ".": compiled("index"),
    "./extra": compiled("nested/extra"),
    "./notes.txt": "./resources/notes.txt",
    "./guides/*": "./resources/guides/*"
  }),
  "packages/tools/resources/notes.txt": "notes",
  "packages/tools/resources/guides/start.md": "start here",
  "packages/tools/dist/index.js": "export const tool = { home: import.meta.url }\n",
  "packages/tools/dist/nested/extra.js": 'export { tool } from "@codevisor/tools"\n',
  "packages/unbuilt/package.json": manifest("unbuilt", { ".": compiled("index") }),
  "plugins/hosts/package.json": manifest("plugin-hosts", {
    "./package.json": "./package.json",
    "./*": { import: "./dist/*.js" }
  }),
  "plugins/hosts/dist/nested/regions.js": 'export const region = "eu"\n',
  "plugins/kit/package.json": manifest("plugin-kit", { ".": compiled("index") }),
  "plugins/kit/dist/index.js": "export {}\n"
}

test("packages load from the runtime's own folder after it moves", async (t) => {
  const root = await realpath(await mkdtemp(join(tmpdir(), "codevisor package links ")))
  t.after(() => rm(root, { recursive: true, force: true }))
  const built = join(root, "built")
  for (const [path, content] of Object.entries(files)) {
    await mkdir(dirname(join(built, path)), { recursive: true })
    await writeFile(join(built, path), content)
  }
  await mkdir(join(built, "node_modules/@codevisor"), { recursive: true })
  for (const name of ["tools", "unbuilt"]) {
    const link = join(built, "node_modules/@codevisor", name)
    await symlink(join(built, "packages", name), link, "junction")
  }

  execFileSync(process.execPath, [script, built])
  const installed = join(root, "installed")
  await rename(built, installed)

  const output = JSON.parse(
    execFileSync(process.execPath, [join(installed, "main.js")], { encoding: "utf8" })
  )
  assert.equal(output.same, true)
  assert.equal(fileURLToPath(output.home), join(installed, "packages/tools/dist/index.js"))
  assert.equal(output.region, "eu")
  assert.equal(await readFile(new URL(output.notes), "utf8"), "notes")
  assert.equal(await readFile(new URL(output.guide), "utf8"), "start here")
  await readFile(join(installed, "node_modules/@codevisor/plugin-kit/package.json"))
  await assert.rejects(readFile(join(installed, "node_modules/@codevisor/unbuilt/package.json")))
  assert.equal(
    await readFile(join(installed, "packages/unbuilt/package.json"), "utf8"),
    files["packages/unbuilt/package.json"]
  )
})
