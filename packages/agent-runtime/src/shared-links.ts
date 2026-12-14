import { createHash, randomUUID } from "node:crypto"
import { lstat, readdir, readFile, rename, rm, stat, symlink, writeFile } from "node:fs/promises"
import { basename, dirname, join } from "node:path"

import { Schema } from "effect"

const NOTE_SUFFIX = ".codevisor-copy"

const CopyNote = Schema.Array(Schema.String)

export const linkShared = async (
  source: string,
  destination: string,
  platform: NodeJS.Platform = process.platform
): Promise<void> => {
  if (platform === "win32") {
    await shareWithoutSymlinks(source, destination).catch(
      ignoring("ENOENT", "EBUSY", "EPERM", "EACCES")
    )
  } else {
    await symlink(source, destination).catch(ignoring("EEXIST"))
  }
}

export const sharedNames = async (
  from: string,
  to: string,
  platform: NodeJS.Platform = process.platform
): Promise<ReadonlyArray<string>> => {
  if (platform !== "win32") return readdir(from)
  const [present, beside] = await Promise.all(
    [from, to].map((folder) => readdir(folder).catch((): Array<string> => []))
  )
  const copied = beside!
    .filter((name) => name.endsWith(NOTE_SUFFIX))
    .map((name) => name.slice(1, -NOTE_SUFFIX.length))
  return [...new Set([...present!, ...copied])]
}

export const isSharedCopy = async (path: string): Promise<boolean> =>
  (await unchangedCopy(path)) !== undefined

const shareWithoutSymlinks = async (source: string, destination: string): Promise<void> => {
  const shared = await stat(source).catch(ignoring("ENOENT"))
  const copy = await unchangedCopy(destination)
  if (shared?.isFile() === true) {
    if (copy !== undefined) await refreshCopy(source, destination, copy)
    else if (!(await exists(destination))) await makeCopy(source, destination)
    return
  }
  if (copy !== undefined) {
    await rm(destination)
    await rm(notePath(destination))
  }
  if (shared !== undefined) {
    await symlink(source, destination, "junction").catch(ignoring("EEXIST"))
  }
}

const makeCopy = async (source: string, destination: string): Promise<void> => {
  const content = await readFile(source)
  await writeNote(destination, [digest(content)])
  await writeFile(destination, content, { flag: "wx", mode: 0o600 }).catch(ignoring("EEXIST"))
}

const refreshCopy = async (source: string, destination: string, copy: string): Promise<void> => {
  const content = await readFile(source)
  const wanted = digest(content)
  if (wanted === copy) return
  await writeNote(destination, [copy, wanted])
  if (await replaceFile(destination, content, () => isSharedCopy(destination))) {
    await writeNote(destination, [wanted])
  }
}

const unchangedCopy = async (path: string): Promise<string | undefined> => {
  try {
    const note = await readFile(notePath(path), "utf8")
    const copies = Schema.decodeUnknownSync(CopyNote)(JSON.parse(note))
    const content = digest(await readFile(path))
    return copies.find((copy) => copy === content)
  } catch {
    return undefined
  }
}

const writeNote = (destination: string, copies: typeof CopyNote.Type): Promise<boolean> =>
  replaceFile(notePath(destination), JSON.stringify(copies))

const replaceFile = async (
  path: string,
  content: string | Uint8Array,
  stillWanted: () => Promise<boolean> = () => Promise.resolve(true)
): Promise<boolean> => {
  const temporary = join(dirname(path), `.${randomUUID()}.tmp`)
  try {
    await writeFile(temporary, content, { mode: 0o600 })
    if (!(await stillWanted())) return false
    await rename(temporary, path)
    return true
  } finally {
    await rm(temporary, { force: true })
  }
}

const exists = (path: string): Promise<boolean> =>
  lstat(path).then(
    () => true,
    () => false
  )

const notePath = (destination: string): string =>
  join(dirname(destination), `.${basename(destination)}${NOTE_SUFFIX}`)

const digest = (content: Uint8Array): string => createHash("sha256").update(content).digest("hex")

const ignoring =
  (...codes: ReadonlyArray<string>) =>
  (cause: unknown): undefined => {
    if (cause instanceof Error && "code" in cause && codes.includes(String(cause.code))) return
    throw cause
  }
