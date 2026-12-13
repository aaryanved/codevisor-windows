import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..")
const workspaceRoots = ["apps", "packages", "plugins"]
const output = process.argv[2]

const workspaceDirectories = () =>
  workspaceRoots.flatMap((parent) =>
    readdirSync(join(root, parent), { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => `${parent}/${entry.name}`)
  )

const reportFiles = () =>
  workspaceDirectories()
    .map((directory) => ({ directory, report: join(root, directory, "tmp", "junit.xml") }))
    .filter(({ report }) => existsSync(report))

const decode = (text) =>
  text
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&apos;", "'")
    .replaceAll("&#xA;", "\n")
    .replaceAll("&amp;", "&")

const attribute = (tag, name) => {
  const match = tag.match(new RegExp(`\\s${name}="([^"]*)"`))
  return match ? decode(match[1]) : ""
}

const firstLine = (text) =>
  decode(text)
    .split("\n")
    .map((line) => line.trim())
    .find((line) => line.length > 0) ?? ""

const failureMessage = (body) => {
  const failure = body.match(/<(?:failure|error)\b([^>]*)>([\s\S]*?)<\/(?:failure|error)>/)
  if (!failure) return ""
  const message = attribute(failure[1], "message") || firstLine(failure[2])
  return message.replace(/\s+/g, " ").trim().slice(0, 300)
}

const failuresIn = ({ directory, report }) => {
  const xml = readFileSync(report, "utf8")
  const cases = xml.matchAll(/<testcase\b([^>]*)>([\s\S]*?)<\/testcase>/g)
  return [...cases]
    .filter(([, , body]) => /<(failure|error)\b/.test(body))
    .map(([, tag, body]) => ({
      package: directory,
      file: attribute(tag, "classname"),
      test: attribute(tag, "name"),
      message: failureMessage(body)
    }))
}

const countByPackage = (failures) => {
  const counts = new Map()
  for (const failure of failures)
    counts.set(failure.package, (counts.get(failure.package) ?? 0) + 1)
  return [...counts].toSorted(([a], [b]) => a.localeCompare(b))
}

const failures = reportFiles().flatMap(failuresIn)
const lines = failures.map((f) => `${f.package}\t${f.file}\t${f.test}\t${f.message}`)

if (output) writeFileSync(output, `${lines.join("\n")}\n`)
for (const [name, count] of countByPackage(failures))
  console.log(`${String(count).padStart(5)}  ${name}`)
console.log(`${String(failures.length).padStart(5)}  total failing test cases`)
