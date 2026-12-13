import { execFile } from "node:child_process"
import { promisify } from "node:util"

import { binaryIdentity, launchCommand } from "@codevisor/agent-runtime"

export interface OpenCodeVersionProbeDeps {
  readonly run?: (command: string) => Promise<string>
  readonly identity?: (command: string) => string | undefined
}

const runVersion = async (command: string) => {
  const launch = launchCommand(command, ["--version"], process.env)
  const result = await promisify(execFile)(launch.command, launch.args, {
    ...launch.options,
    timeout: 5_000
  })
  return result.stdout
}

export const parseOpenCodeMajorVersion = (output: string): number | undefined => {
  const match = output.match(/\bv?(\d+)\.\d+\.\d+/)
  return match?.[1] === undefined ? undefined : Number(match[1])
}

export const makeOpenCodeVersionProbe = (deps: OpenCodeVersionProbeDeps = {}) => {
  const run = deps.run ?? runVersion
  const identity = deps.identity ?? binaryIdentity
  const cache = new Map<
    string,
    { readonly identity: string | undefined; readonly major: Promise<number | undefined> }
  >()
  return async (command: string): Promise<number | undefined> => {
    const current = identity(command)
    const cached = cache.get(command)
    if (cached !== undefined && current !== undefined && cached.identity === current) {
      return cached.major
    }
    const major = run(command).then(parseOpenCodeMajorVersion, () => undefined)
    cache.set(command, { identity: current, major })
    return major
  }
}
