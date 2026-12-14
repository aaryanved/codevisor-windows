import { spawn } from "node:child_process"
import { once } from "node:events"
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { createServer } from "node:http"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { text } from "node:stream/consumers"

import { describe, expect, it, onTestFinished } from "vitest"

import { listeningPort } from "../test-support-net.js"
import {
  grokCredentialPlan,
  grokCurlConfig,
  grokCurlConfigPath,
  grokTokenScript
} from "./shared-provider-grok.js"

const tokenBroker = async () => {
  const requests: Array<{ authorization: string | undefined; body: string }> = []
  let status = 200
  const server = createServer(async (request, response) => {
    requests.push({
      authorization: request.headers.authorization,
      body: await text(request)
    })
    response.statusCode = status
    response.end('{"access_token":"fresh"}')
  })
  server.listen(0, "127.0.0.1")
  await once(server, "listening")
  onTestFinished(() => new Promise<void>((resolve) => server.close(() => resolve())))
  return {
    requests,
    url: `http://127.0.0.1:${listeningPort(server)}/`,
    refuse: () => {
      status = 401
    }
  }
}

const runAsGrokDoes = async (command: string, env: Record<string, string>) => {
  const shell = process.platform === "win32" ? ["cmd", "/C"] : ["sh", "-c"]
  const child = spawn(shell[0]!, [shell[1]!, command], {
    env: {
      PATH: process.env.PATH,
      SystemRoot: process.env.SystemRoot,
      HTTP_PROXY: "http://127.0.0.1:9",
      ...env
    },
    stdio: ["ignore", "pipe", "ignore"]
  })
  const [output, [exitCode]] = await Promise.all([text(child.stdout), once(child, "close")])
  return { output, exitCode }
}

describe("Grok's shared sign-in", () => {
  it("fetches a token with the command Grok runs, forcing a new one when it expired", async () => {
    const { requests, url, refuse } = await tokenBroker()
    const parent = await mkdtemp(join(tmpdir(), "codevisor-grok-"))
    onTestFinished(() => rm(parent, { force: true, maxRetries: 10, recursive: true }))
    const root = join(parent, "José's (work) account")
    await mkdir(root)
    const token = grokTokenScript(root)
    await writeFile(token.path, token.content)
    await writeFile(grokCurlConfigPath(root), grokCurlConfig(url, "capability"))

    const command = grokCredentialPlan(root, undefined, { capability: "capability" }).env
      .GROK_AUTH_PROVIDER_COMMAND!
    const fresh = { output: '{"access_token":"fresh"}', exitCode: 0 }
    expect(await runAsGrokDoes(command, {})).toEqual(fresh)
    expect(await runAsGrokDoes(command, { GROK_AUTH_EXPIRED: "1" })).toEqual(fresh)
    expect(requests).toEqual([
      { authorization: "Bearer capability", body: "{}" },
      { authorization: "Bearer capability", body: '{"force":true}' }
    ])

    refuse()
    expect(await runAsGrokDoes(command, {})).toEqual({ output: "", exitCode: 22 })
  })
})
