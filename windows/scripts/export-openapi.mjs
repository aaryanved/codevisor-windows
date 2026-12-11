import { spawnSync } from "node:child_process"
import { mkdirSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"

const methods = new Set(["get", "put", "post", "delete", "patch", "head", "options"])
const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..")
const api = await import(pathToFileURL(join(root, "packages/api/dist/index.js")).href)

const document = api.makeOpenApiDocument(process.env.CODEVISOR_VERSION ?? "dev")
const output = join(root, "windows/openapi/openapi.json")
mkdirSync(dirname(output), { recursive: true })
writeFileSync(output, `${JSON.stringify(document)}\n`)

const format = spawnSync(
  "bun",
  ["x", "oxfmt", "-c", ".oxfmtrc.json", "--disable-nested-config", "--write", output],
  { cwd: root, stdio: "inherit" }
)
if (format.status !== 0) process.exit(format.status ?? 1)

const operations = Object.values(document.paths).flatMap((item) =>
  Object.keys(item).filter((key) => methods.has(key))
)
console.log(
  `wrote ${output}: ${Object.keys(document.paths).length} paths, ${operations.length} operations`
)
