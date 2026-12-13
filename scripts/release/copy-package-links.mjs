import { copyFile, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises"
import { join, posix } from "node:path"
import process from "node:process"

const runtime = process.argv[2]
if (runtime === undefined) throw new Error("usage: copy-package-links.mjs <runtime-dir>")

await rm(join(runtime, "node_modules/@codevisor"), { recursive: true, force: true })

for (const group of ["packages", "plugins"]) {
  for (const entry of await readdir(join(runtime, group), { withFileTypes: true })) {
    if (entry.isDirectory()) await copyPackage(posix.join(group, entry.name))
  }
}

async function copyPackage(source) {
  const files = await filesIn(source)
  if (!files.some((file) => file.startsWith("./dist/"))) return

  const {
    name,
    version,
    exports = {}
  } = JSON.parse(await readFile(join(runtime, source, "package.json"), "utf8"))
  const destination = posix.join("node_modules", name)
  const exported = Object.entries(exports).flatMap(([key, target]) => expand(key, target, files))
  for (const { file, isModule } of exported) {
    await (isModule ? writeModule : copyResource)(source, destination, file)
  }
  const manifest = {
    name,
    version,
    type: "module",
    exports: Object.fromEntries(exported.map(({ key, file }) => [key, file]))
  }
  await writeFile(join(runtime, destination, "package.json"), `${JSON.stringify(manifest)}\n`)
}

function expand(key, target, files) {
  const isModule = typeof target?.import === "string"
  const pattern = isModule ? target.import : target
  if (typeof pattern !== "string") return []

  const [start, end] = pattern.split("*")
  if (end === undefined) return files.includes(pattern) ? [{ key, file: pattern, isModule }] : []

  return files
    .filter((file) => file.startsWith(start) && file.endsWith(end))
    .map((file) => {
      const matched = file.slice(start.length, file.length - end.length)
      return { key: key.replace("*", () => matched), file, isModule }
    })
}

async function writeModule(source, destination, file) {
  const path = posix.join(destination, file)
  const target = posix.relative(posix.dirname(path), posix.join(source, file))
  await mkdir(join(runtime, posix.dirname(path)), { recursive: true })
  await writeFile(join(runtime, path), `export * from ${JSON.stringify(target)}\n`)
}

async function copyResource(source, destination, file) {
  const path = join(runtime, destination, file)
  await mkdir(join(runtime, destination, posix.dirname(file)), { recursive: true })
  await copyFile(join(runtime, source, file), path)
}

async function filesIn(source) {
  const root = join(runtime, source)
  const entries = await readdir(root, { recursive: true, withFileTypes: true })
  return entries
    .filter((entry) => entry.isFile())
    .map((entry) => {
      const path = join(entry.parentPath, entry.name).slice(root.length + 1)
      return `./${path.replaceAll("\\", "/")}`
    })
}
