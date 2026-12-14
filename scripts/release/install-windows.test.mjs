import assert from "node:assert/strict"
import { execFile, execFileSync, spawn } from "node:child_process"
import { createHash, randomUUID } from "node:crypto"
import { once } from "node:events"
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync
} from "node:fs"
import { createServer } from "node:http"
import { tmpdir } from "node:os"
import { basename, delimiter, join } from "node:path"
import { after, before, describe, test } from "node:test"
import { fileURLToPath } from "node:url"
import { promisify } from "node:util"

const run = promisify(execFile)
const system = join(process.env.SystemRoot ?? "", "System32")
const shells = [
  join(system, "WindowsPowerShell", "v1.0", "powershell.exe"),
  ...(process.env.PATH ?? "").split(delimiter).map((folder) => join(folder, "pwsh.exe"))
].filter((shell) => existsSync(shell))
const installer = fileURLToPath(new URL("../../apps/www/public/install.ps1", import.meta.url))
const archivePath = "/codevisor-server-win32-x64.tar.gz"

const cli = `import { appendFileSync, existsSync, readFileSync, rmSync } from "node:fs"
const { CODEVISOR_DATA_DIR, CODEVISOR_LOGS_DIR, TEST_RUNNING, TEST_STOP_FAILS } = process.env
const args = process.argv.slice(2)
const input = args[0] === "auth" ? readFileSync(0, "utf8").trim() : ""
const folders = [CODEVISOR_DATA_DIR, CODEVISOR_LOGS_DIR]
appendFileSync(import.meta.dirname + "/../../calls.jsonl", JSON.stringify({ args, input, folders }) + "\\n")
if (args[0] === "start" && process.env.CODEVISOR_VERSION) process.exit(1)
if (args[0] === "status") process.exit(existsSync(TEST_RUNNING) ? 0 : 1)
if (args[0] === "stop") {
  if (TEST_STOP_FAILS) process.exit(1)
  const pidFile = CODEVISOR_DATA_DIR + "/server.pid"
  if (existsSync(pidFile)) process.kill(Number(readFileSync(pidFile, "utf8")))
  rmSync(pidFile, { force: true })
}
`

const commands = (result) => result.calls.map(({ args }) => args.join(" "))

const until = async (child, event) => {
  if (child.exitCode === null && child.signalCode === null) await once(child, event)
}

describe("install.ps1", { skip: process.platform !== "win32" }, () => {
  let shared
  let server
  let base
  const files = new Map()

  const publish = (name, bytes, digestOf = bytes) => {
    const digest = createHash("sha256").update(digestOf).digest("hex")
    files.set(`/${name}${archivePath}`, bytes)
    files.set(`/${name}${archivePath}.sha256`, `${digest}\n`)
  }

  before(async () => {
    shared = mkdtempSync(join(tmpdir(), "codevisor-installer-files-"))
    const runtime = join(shared, "runtime")
    const deep = join(runtime, ...Array(12).fill("a-folder-name-of-20ch"))
    mkdirSync(join(runtime, "bin"), { recursive: true })
    mkdirSync(deep, { recursive: true })
    writeFileSync(join(deep, "file.txt"), "deep")
    writeFileSync(join(runtime, "cli.js"), cli)
    writeFileSync(join(runtime, "package.json"), '{"type":"module"}')
    copyFileSync(process.execPath, join(runtime, "bin", "node.exe"))
    for (const name of ["codevisor", "codevisor-server", "codevisor-terminal-proxy"]) {
      writeFileSync(join(runtime, "bin", `${name}.cmd`), `@echo ${name} %*\r\n`)
    }
    const archive = join(shared, "server.tar.gz")
    execFileSync(join(system, "tar.exe"), ["-czf", archive, "-C", runtime, "."])
    const bytes = readFileSync(archive)
    publish("good", bytes)
    publish("altered", Buffer.from("something else"), bytes)
    publish("broken", bytes.subarray(0, bytes.length / 2))

    server = createServer((request, response) => {
      const body = files.get(request.url)
      response.writeHead(body === undefined ? 404 : 200).end(body)
    })
    server.listen(0, "127.0.0.1")
    await once(server, "listening")
    base = `http://127.0.0.1:${server.address().port}`
  })

  after(() => {
    server.close()
    rmSync(shared, { recursive: true, force: true })
  })

  const machine = (t, shell) => {
    const root = mkdtempSync(join(tmpdir(), "codevisor installer é "))
    const programs = []
    t.after(async () => {
      for (const program of programs) {
        program.kill()
        await until(program, "exit")
      }
      rmSync(root, { recursive: true, force: true, maxRetries: 10 })
    })
    const calls = join(root, "calls.jsonl")
    const running = join(root, "running")
    const dataDir = join(root, "data")
    const serverDir = join(root, ".codevisor", "server")
    const baseEnv = {
      SystemRoot: process.env.SystemRoot,
      PROCESSOR_ARCHITECTURE: "AMD64",
      PATH: system,
      PATHEXT: ".COM;.EXE;.BAT;.CMD",
      TEMP: root,
      TMP: root,
      USERPROFILE: root,
      CODEVISOR_VERSION: "v0.1.99",
      CODEVISOR_SERVER_ARCHIVE_BASE: `${base}/good`,
      CODEVISOR_DATA_DIR: dataDir,
      CODEVISOR_NO_SERVICE: "1",
      TEST_INSTALLER: installer,
      TEST_RUNNING: running
    }
    const recordedCalls = () =>
      readFileSync(calls, "utf8")
        .split("\n")
        .filter(Boolean)
        .map((line) => JSON.parse(line))
    const install = async (env = {}, how = ["-File", installer]) => {
      writeFileSync(calls, "")
      const child = run(
        shell,
        ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", ...how],
        { env: { ...baseEnv, ...env } }
      )
      child.child.stdin.end()
      const result = await child.then(
        ({ stdout, stderr }) => ({ code: 0, output: stdout + stderr }),
        ({ code, stdout, stderr }) => ({ code, output: stdout + stderr })
      )
      return { ...result, calls: recordedCalls() }
    }
    const installOld = async () => {
      const result = await install()
      assert.equal(result.code, 0, result.output)
      writeFileSync(join(serverDir, "from-the-old-version"), "")
    }
    const keptOld = () => existsSync(join(serverDir, "from-the-old-version"))
    const idle = async (node, cwd = root) => {
      const child = spawn(node, ["-e", "setInterval(() => {}, 1000)"], { cwd, stdio: "ignore" })
      programs.push(child)
      await once(child, "spawn")
      return child
    }
    const recordServer = (child) => writeFileSync(join(dataDir, "server.pid"), `${child.pid}\n`)
    const launch = async (command) => {
      const path = join(root, ".local", "bin", `${command}.cmd`)
      const { stdout } = await run(
        join(system, "cmd.exe"),
        ["/d", "/s", "/c", `""${path}" status"`],
        {
          env: baseEnv,
          windowsVerbatimArguments: true
        }
      )
      return stdout.trim()
    }
    const logonTask = async (user) => {
      const named = { env: { ...baseEnv, TEST_TASK: `Codevisor server (TEST ${user})` } }
      const powershell = (script) => run(shell, ["-NoProfile", "-Command", script], named)
      t.after(() => powershell("Unregister-ScheduledTask $env:TEST_TASK -Confirm:$false"))
      const { stdout } = await powershell(
        "$task = Get-ScheduledTask $env:TEST_TASK; $action = $task.Actions[0]; " +
          "$me = [Security.Principal.WindowsIdentity]::GetCurrent().Name; " +
          "@{ program = $action.Execute; arguments = $action.Arguments; folder = $action.WorkingDirectory; " +
          "trigger = $task.Triggers[0].CimClass.CimClassName; mine = $task.Triggers[0].UserId -eq $me; " +
          "priority = $task.Settings.Priority; battery = -not $task.Settings.DisallowStartIfOnBatteries " +
          "} | ConvertTo-Json | ForEach-Object { [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($_)) }"
      )
      return JSON.parse(Buffer.from(stdout, "base64").toString("utf8"))
    }
    const signIn = async ({ program, arguments: line, folder }) => {
      writeFileSync(calls, "")
      await run(program, [line], {
        cwd: folder,
        env: { SystemRoot: process.env.SystemRoot, USERPROFILE: root, PATH: system },
        windowsVerbatimArguments: true
      })
      return recordedCalls()
    }
    const left = () => readdirSync(join(root, ".codevisor")).toSorted()
    return {
      root,
      running,
      dataDir,
      serverDir,
      install,
      installOld,
      keptOld,
      idle,
      recordServer,
      launch,
      logonTask,
      signIn,
      left
    }
  }

  for (const shell of shells) {
    describe(basename(shell), () => {
      test("installs the server and adds its commands", async (t) => {
        const { serverDir, install, launch, left } = machine(t, shell)
        const result = await install()

        assert.equal(result.code, 0, result.output)
        assert.match(result.output, /codevisor-server 0\.1\.99 installed/)
        assert.match(result.output, /\.local\\bin is not on your PATH/)
        assert.deepEqual(result.calls, [])
        assert.ok(existsSync(join(serverDir, "cli.js")))
        assert.deepEqual(left(), ["logs", "server"])
        assert.equal(await launch("codevisor"), "codevisor status")
        assert.equal(await launch("codevisor-server"), "codevisor-server status")
      })

      test("installs into a chosen folder written with a trailing backslash", async (t) => {
        const { root, install, launch } = machine(t, shell)
        const env = {
          CODEVISOR_INSTALL_DIR: `${join(root, "chosen é 100%")}\\`,
          USERPROFILE: shared
        }
        const result = await install({ ...env, CODEVISOR_BIN_DIR: join(root, ".local", "bin") })

        assert.equal(result.code, 0, result.output)
        assert.ok(existsSync(join(root, "chosen é 100%", "cli.js")))
        assert.equal(await launch("codevisor"), "codevisor status")
      })

      test("leaves the PowerShell session it runs in unchanged", async (t) => {
        const { install } = machine(t, shell)
        const script =
          "Get-Content -Raw $env:TEST_INSTALLER | Invoke-Expression; " +
          '"after: [$ErrorActionPreference] [$installDir] [$(Get-Command Write-Step -ErrorAction Ignore)]"'
        const result = await install({}, ["-Command", script])

        assert.match(result.output, /after: \[Continue\] \[\] \[\]/)
      })

      test("replaces a server that is answering and starts the new one", async (t) => {
        const { running, install, installOld, keptOld, left } = machine(t, shell)
        await installOld()
        writeFileSync(running, "")
        const result = await install({ CODEVISOR_PORT: "48000" })

        assert.equal(result.code, 0, result.output)
        assert.deepEqual(commands(result), [
          "status --json --port 48000",
          "stop --port 48000",
          "start --port 48000"
        ])
        assert.ok(!keptOld())
        assert.deepEqual(left(), ["logs", "server"])
      })

      test("starts the new server even when the old one wasn't answering", async (t) => {
        const { serverDir, install, installOld, keptOld, idle, recordServer } = machine(t, shell)
        await installOld()
        recordServer(await idle(join(serverDir, "bin", "node.exe")))
        const result = await install()

        assert.equal(result.code, 0, result.output)
        assert.deepEqual(commands(result), ["stop", "start"])
        assert.ok(!keptOld())
      })

      test("doesn't stop another program that has the old server's process id", async (t) => {
        const { dataDir, install, installOld, keptOld, idle, recordServer } = machine(t, shell)
        await installOld()
        const other = await idle(process.execPath)
        recordServer(other)
        const result = await install()

        assert.equal(result.code, 0, result.output)
        assert.deepEqual(commands(result), ["status --json"])
        assert.equal(other.exitCode, null)
        assert.ok(!existsSync(join(dataDir, "server.pid")))
        assert.ok(!keptOld())
      })

      test("starts the server now and whenever its user signs in", async (t) => {
        const { root, install, logonTask, signIn } = machine(t, shell)
        const user = randomUUID()
        const result = await install(
          {
            CODEVISOR_DATA_DIR: "~\\R&D 100% data",
            CODEVISOR_LOGS_DIR: ".\\R&D 100% logs",
            CODEVISOR_NO_SERVICE: "",
            CODEVISOR_PORT: "48000",
            USERDOMAIN: "TEST",
            USERNAME: user
          },
          ["-Command", "Set-Location $env:USERPROFILE; & $env:TEST_INSTALLER"]
        )
        const task = await logonTask(user)
        const { arguments: line, folder, trigger, mine, priority, battery } = task
        const folders = [join(root, "R&D 100% data"), join(root, "R&D 100% logs")]
        const start = { args: ["start", "--port", "48000"], input: "", folders }

        assert.equal(result.code, 0, result.output)
        assert.deepEqual(result.calls, [start])
        assert.equal(basename(task.program), "conhost.exe")
        assert.equal(line, "--headless cmd.exe /d /c .\\start-at-logon.cmd")
        assert.equal(folder, folders[0])
        assert.deepEqual([trigger, mine], ["MSFT_TaskLogonTrigger", true])
        assert.deepEqual([priority, battery], [4, true])
        assert.deepEqual(await signIn(task), [start])
      })

      test("finishes when the sign-in task can't be added", async (t) => {
        const { install } = machine(t, shell)
        const result = await install({ CODEVISOR_NO_SERVICE: "", USERNAME: "not/a:name" })

        assert.equal(result.code, 0, result.output)
        assert.match(result.output, /could not add a task/)
        assert.match(result.output, /codevisor\.cmd" start/)
        assert.deepEqual(result.calls, [])
      })

      test("joins the account with an invite passed on stdin", async (t) => {
        const { install } = machine(t, shell)
        const result = await install({
          CODEVISOR_INVITE: "code",
          CODEVISOR_MACHINE_NAME: "R&D %PATH%"
        })

        assert.equal(result.code, 0, result.output)
        assert.deepEqual(
          result.calls.map(({ args, input }) => [args, input]),
          [
            [["start"], ""],
            [["auth", "login", "--invite", "-", "--name", "R&D %PATH%"], "code"]
          ]
        )
      })

      for (const [name, message] of [
        ["altered", /checksum mismatch/],
        ["broken", /could not extract/]
      ]) {
        test(`keeps the installed server running when the download is ${name}`, async (t) => {
          const { running, install, installOld, keptOld, left } = machine(t, shell)
          await installOld()
          writeFileSync(running, "")
          const result = await install({ CODEVISOR_SERVER_ARCHIVE_BASE: `${base}/${name}` })

          assert.equal(result.code, 1)
          assert.match(result.output, message)
          assert.deepEqual(result.calls, [])
          assert.ok(keptOld())
          assert.deepEqual(left(), ["logs", "server"])
        })
      }

      test("starts the old server again when its folder can't be replaced", async (t) => {
        const { running, serverDir, install, installOld, keptOld, idle, left } = machine(t, shell)
        await installOld()
        writeFileSync(running, "")
        await idle(process.execPath, serverDir)
        const result = await install()

        assert.equal(result.code, 1)
        assert.match(result.output, /could not replace/)
        assert.deepEqual(commands(result), ["status --json", "stop", "start"])
        assert.ok(keptOld())
        assert.deepEqual(left(), ["logs", "server"])
      })

      test("finishes when a program from the old version is still running", async (t) => {
        const { serverDir, install, installOld, keptOld, idle, left } = machine(t, shell)
        await installOld()
        const program = await idle(join(serverDir, "bin", "node.exe"))
        const result = await install()

        assert.equal(result.code, 0, result.output)
        assert.ok(!keptOld())
        assert.equal(left().filter((name) => name.startsWith("server.old-")).length, 1)

        program.kill()
        await until(program, "exit")
        assert.equal((await install()).code, 0)
        assert.deepEqual(left(), ["logs", "server"])
      })

      test("changes nothing when the old server won't stop", async (t) => {
        const { running, install, installOld, keptOld, left } = machine(t, shell)
        await installOld()
        writeFileSync(running, "")
        const result = await install({ TEST_STOP_FAILS: "1" })

        assert.equal(result.code, 1)
        assert.match(result.output, /could not stop/)
        assert.ok(keptOld())
        assert.deepEqual(left(), ["logs", "server"])
      })

      test("leaves a folder that isn't a Codevisor server alone", async (t) => {
        const { root, install } = machine(t, shell)
        const mine = join(root, "mine")
        mkdirSync(mine)
        writeFileSync(join(mine, "notes.txt"), "keep")
        const result = await install({ CODEVISOR_INSTALL_DIR: mine })

        assert.equal(result.code, 1)
        assert.equal(readFileSync(join(mine, "notes.txt"), "utf8"), "keep")
      })

      test("removes only the folders it made itself", async (t) => {
        const { root, install, installOld, left } = machine(t, shell)
        await installOld()
        mkdirSync(join(root, ".codevisor", "server.old-backup"))
        mkdirSync(join(root, ".codevisor", `server.new-${randomUUID()}`))
        const result = await install()

        assert.equal(result.code, 0, result.output)
        assert.deepEqual(left(), ["logs", "server", "server.old-backup"])
      })

      test("replaces the old version when its process id can't be read", async (t) => {
        const { dataDir, install, installOld, keptOld } = machine(t, shell)
        await installOld()
        writeFileSync(join(dataDir, "server.pid"), "\0\0\0\0")
        const result = await install()

        assert.equal(result.code, 0, result.output)
        assert.ok(!keptOld())
      })

      test("stops nothing when the commands can't be added", async (t) => {
        const { root, running, install, installOld, keptOld } = machine(t, shell)
        await installOld()
        writeFileSync(running, "")
        const result = await install({ CODEVISOR_BIN_DIR: join(root, "calls.jsonl") })

        assert.equal(result.code, 1)
        assert.deepEqual(result.calls, [])
        assert.ok(keptOld())
      })
    })
  }
})
