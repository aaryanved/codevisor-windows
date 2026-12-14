import { execFile } from "node:child_process"
import { createHash, randomUUID } from "node:crypto"
import { link, mkdir, mkdtemp, readdir, rename, rm, symlink, writeFile } from "node:fs/promises"
import { basename, join } from "node:path"
import { setTimeout as delay } from "node:timers/promises"
import { promisify } from "node:util"

import { describeCli, managedBin } from "./cli-detect.js"
import { archiveName, checksumFor, type CliPlatform, type CliReleaseSpec } from "./cli-release.js"
import type { GitHostCli } from "./git-host.js"

export interface CliTools {
  readonly toolsDir: string | undefined
  readonly platform: CliPlatform
  readonly releasesUrl: string
}

export class CliInstallError extends Error {}

interface CliRelease {
  readonly tag: string
  readonly version: string
  readonly archive: string
}

const metadataTimeoutMs = 30_000
const archiveTimeoutMs = 5 * 60_000
const releaseTag = /^v(\d+\.\d+\.\d+)$/
const execFileAsync = promisify(execFile)
const removal = { recursive: true, force: true, maxRetries: 10 } as const
const fileInUse = new Set(["EACCES", "EBUSY", "EPERM"])

export const makeCliInstaller = (
  spec: CliReleaseSpec,
  tools: CliTools
): ((env: NodeJS.ProcessEnv) => Promise<GitHostCli>) => {
  let installing: Promise<GitHostCli> | undefined
  return (env) => {
    installing ??= installCli(spec, tools, env).finally(() => {
      installing = undefined
    })
    return installing
  }
}

const installCli = async (
  spec: CliReleaseSpec,
  tools: CliTools,
  env: NodeJS.ProcessEnv
): Promise<GitHostCli> => {
  const toolsDir = requireToolsDir(spec, tools)
  const suffix = requireAssetSuffix(spec, tools.platform)

  const release = await latestRelease(spec, tools, suffix)
  const archive = await verifiedArchive(spec, tools, release)

  const installed = await unpack(spec, toolsDir, release, archive, tools.platform)
  const binary = join(installed, spec.binaryPath(release.archive, tools.platform))
  const path = await linkCli(toolsDir, binary, tools.platform)
  await pruneOtherVersions(toolsDir, spec.command, release.version)

  return runnableCli(spec, path, env)
}

const requireToolsDir = (spec: CliReleaseSpec, tools: CliTools): string => {
  if (tools.toolsDir !== undefined) return tools.toolsDir
  throw new CliInstallError(`${spec.command} isn't installed on this machine`)
}

const requireAssetSuffix = (spec: CliReleaseSpec, platform: CliPlatform): string => {
  const suffix = spec.assetSuffix(platform)
  if (suffix !== undefined) return suffix
  throw new CliInstallError(
    `${spec.cliName} can't be installed on ${platform.os} ${platform.arch}.`
  )
}

const latestRelease = async (
  spec: CliReleaseSpec,
  tools: CliTools,
  suffix: string
): Promise<CliRelease> => {
  const response = await download(spec, spec.latestUrl(tools.releasesUrl), metadataTimeoutMs)
  const tag = basename(new URL(response.url).pathname)
  const version = releaseTag.exec(tag)?.[1]
  if (version === undefined) {
    throw new CliInstallError(`Couldn't find the latest ${spec.cliName} release.`)
  }

  return { tag, version, archive: archiveName(spec, version, suffix) }
}

const verifiedArchive = async (
  spec: CliReleaseSpec,
  tools: CliTools,
  release: CliRelease
): Promise<Buffer> => {
  const assetUrl = (name: string): string => spec.assetUrl(tools.releasesUrl, release.tag, name)
  const checksums = await downloadText(spec, assetUrl(spec.checksumsName(release.version)))
  const expected = checksumFor(checksums, release.archive)
  if (expected === undefined) {
    throw new CliInstallError(
      `${spec.cliName} ${release.version} has no checksum for this machine.`
    )
  }

  const archive = await downloadBytes(spec, assetUrl(release.archive))
  if (sha256(archive) !== expected) {
    throw new CliInstallError(`The ${spec.cliName} download didn't match its checksum.`)
  }
  return archive
}

const unpack = async (
  spec: CliReleaseSpec,
  toolsDir: string,
  release: CliRelease,
  archive: Buffer,
  { os }: CliPlatform
): Promise<string> => {
  await mkdir(toolsDir, { recursive: true })
  const staging = await mkdtemp(join(toolsDir, ".install-"))
  try {
    const unpacked = await extract(spec, staging, release.archive, archive)
    const target = join(toolsDir, spec.command, release.version)
    await rm(target, removal)
    await mkdir(join(toolsDir, spec.command), { recursive: true })
    await renameWhenFree(unpacked, target, os)
    return target
  } finally {
    await rm(staging, removal)
  }
}

const extract = async (
  spec: CliReleaseSpec,
  staging: string,
  name: string,
  archive: Buffer
): Promise<string> => {
  const archivePath = join(staging, name)
  const unpacked = join(staging, "unpacked")
  await writeFile(archivePath, archive)
  await mkdir(unpacked)
  try {
    await execFileAsync(tarCommand(), ["-xf", archivePath, "-C", unpacked])
  } catch {
    throw new CliInstallError(`Couldn't unpack the ${spec.cliName} download.`)
  }
  return unpacked
}

const tarCommand = (): string =>
  process.platform === "win32"
    ? join(process.env.SystemRoot ?? "C:\\Windows", "System32", "tar.exe")
    : "tar"

const linkCli = async (toolsDir: string, binary: string, { os }: CliPlatform): Promise<string> => {
  const bin = managedBin(toolsDir)
  const path = join(bin, basename(binary))
  await mkdir(bin, { recursive: true })
  const pending = join(bin, `.${basename(binary)}-${randomUUID()}`)
  const place = os === "win32" ? link : symlink
  await place(binary, pending)
  await renameWhenFree(pending, path, os)
  return path
}

const renameWhenFree = async (
  from: string,
  to: string,
  os: NodeJS.Platform,
  attempt = 1
): Promise<void> => {
  try {
    await rename(from, to)
  } catch (cause) {
    if (os !== "win32" || attempt === 10 || !isFileInUse(cause)) throw cause
    await delay(attempt * 50)
    await renameWhenFree(from, to, os, attempt + 1)
  }
}

const isFileInUse = (cause: unknown): boolean =>
  cause instanceof Error && "code" in cause && fileInUse.has(String(cause.code))

const pruneOtherVersions = async (
  toolsDir: string,
  command: string,
  version: string
): Promise<void> => {
  const versions = await readdir(join(toolsDir, command))
  const stale = versions.filter((name) => name !== version)
  await Promise.all(stale.map((name) => rm(join(toolsDir, command, name), removal)))
}

const runnableCli = async (
  spec: CliReleaseSpec,
  path: string,
  env: NodeJS.ProcessEnv
): Promise<GitHostCli> => {
  const cli = await describeCli(path, env)
  if (cli.version !== undefined) return cli

  throw new CliInstallError(`${spec.cliName} was installed but doesn't run.`)
}

const download = async (
  spec: CliReleaseSpec,
  url: string,
  timeoutMs: number
): Promise<Response> => {
  const response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) }).catch(() => {
    throw offline(spec)
  })
  if (response.ok) return response

  throw new CliInstallError(`Couldn't download ${spec.cliName} (HTTP ${String(response.status)}).`)
}

const downloadText = async (spec: CliReleaseSpec, url: string): Promise<string> => {
  const response = await download(spec, url, metadataTimeoutMs)
  return response.text().catch(() => {
    throw offline(spec)
  })
}

const downloadBytes = async (spec: CliReleaseSpec, url: string): Promise<Buffer> => {
  const response = await download(spec, url, archiveTimeoutMs)
  const bytes = await response.arrayBuffer().catch(() => {
    throw offline(spec)
  })
  return Buffer.from(bytes)
}

const offline = (spec: CliReleaseSpec): CliInstallError =>
  new CliInstallError(
    `Couldn't download ${spec.cliName}. Check this machine's internet connection.`
  )

const sha256 = (bytes: Buffer): string => createHash("sha256").update(bytes).digest("hex")
