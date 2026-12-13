import { execFileSync } from "node:child_process"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"

import { describe, expect, it, onTestFinished } from "vitest"

import { launchCommand, launchTarget } from "./launch-command.js"
import { windowsLaunchCommand, windowsShimTarget } from "./windows-command-shims.js"

const lines = (...text: ReadonlyArray<string>): string => `${text.join("\r\n")}\r\n`

const shimHead = [
  "@ECHO off",
  "GOTO start",
  ":find_dp0",
  "SET dp0=%~dp0",
  "EXIT /b",
  ":start",
  "SETLOCAL",
  "CALL :find_dp0"
]

const nodeShim = (script: string, nodeArgs = ""): string =>
  lines(
    ...shimHead,
    "",
    'IF EXIST "%dp0%\\node.exe" (',
    '  SET "_prog=%dp0%\\node.exe"',
    ") ELSE (",
    '  SET "_prog=node"',
    "  SET PATHEXT=%PATHEXT:;.JS;=;%",
    ")",
    "",
    `endLocal & goto #_undefined_# 2>NUL || title %COMSPEC% & "%_prog%" ${nodeArgs} "%dp0%\\${script}" %*`
  )

const programShim = (program: string): string => lines(...shimHead, `"%dp0%\\${program}"   %*`)

const npm = "C:\\Users\\me\\AppData\\Roaming\\npm"
const env = { Path: "C:\\nodejs", ComSpec: "C:\\Windows\\System32\\cmd.exe" }

const filesOf = (contents: Readonly<Record<string, string>>) => ({
  isFile: (path: string) => path in contents,
  read: (path: string) => contents[path]
})

describe("launching a Windows command file", () => {
  it("starts programs directly", () => {
    const files = filesOf({})
    expect(windowsLaunchCommand("C:\\Tools\\agent.exe", ["a b"], env, files)).toEqual({
      command: "C:\\Tools\\agent.exe",
      args: ["a b"],
      options: {}
    })
    expect(windowsShimTarget("C:\\Tools\\agent.exe", files)).toBe("C:\\Tools\\agent.exe")
  })

  it("starts the script an npm shim wraps with Node", () => {
    const shim = `${npm}\\codex.cmd`
    const script = `${npm}\\node_modules\\@openai\\codex\\bin\\codex.js`
    const files = filesOf({
      [shim]: nodeShim(
        "node_modules\\@openai\\codex\\bin\\codex.js",
        "--no-warnings --use-system-ca"
      ),
      "C:\\nodejs\\node.exe": ""
    })
    expect(windowsLaunchCommand(shim, ["app-server"], env, files)).toEqual({
      command: "C:\\nodejs\\node.exe",
      args: ["--no-warnings", "--use-system-ca", script, "app-server"],
      options: {}
    })
    expect(windowsShimTarget(shim, files)).toBe(script)
  })

  it("prefers the Node beside the shim", () => {
    const shim = `${npm}\\pi.cmd`
    const files = filesOf({
      [shim]: nodeShim("..\\pi\\cli.js"),
      [`${npm}\\node.exe`]: "",
      "C:\\nodejs\\node.exe": ""
    })
    expect(windowsLaunchCommand(shim, [], env, files)).toEqual({
      command: `${npm}\\node.exe`,
      args: ["C:\\Users\\me\\AppData\\Roaming\\pi\\cli.js"],
      options: {}
    })
  })

  it("starts the program an npm shim wraps", () => {
    const shim = `${npm}\\claude.CMD`
    const program = `${npm}\\node_modules\\@anthropic-ai\\claude-code\\bin\\claude.exe`
    const files = filesOf({
      [shim]: programShim("node_modules\\@anthropic-ai\\claude-code\\bin\\claude.exe")
    })
    expect(windowsLaunchCommand(shim, ["--version"], env, files)).toEqual({
      command: program,
      args: ["--version"],
      options: {}
    })
    expect(windowsShimTarget(shim, files)).toBe(program)
  })

  it.each([
    ["a shim that sets variables", nodeShim("a.js").replace("\r\n\r\n", "\r\n@SET A=1\r\n\r\n")],
    ["a shim for another interpreter", nodeShim("a.py").replaceAll("node", "python")],
    ["a shim for a file without an extension", programShim("agent")],
    ["a script of its own", lines("@echo off", "node agent.js %*")],
    ["a shim without a Node to run it", nodeShim("a.js")]
  ])("runs %s through the command prompt", (_name, text) => {
    const path = "C:\\My Tools\\agent.cmd"
    expect(windowsLaunchCommand(path, ["--version"], env, filesOf({ [path]: text }))).toEqual({
      command: "C:\\Windows\\System32\\cmd.exe",
      args: ["/d", "/e:ON", "/v:OFF", "/c", '""C:\\My Tools\\agent.cmd" "--version""'],
      options: { windowsVerbatimArguments: true }
    })
  })

  it.each([
    ["%PATH%", '"%%cd:~,%PATH%%cd:~,%"'],
    ['a"b', '"a""b"'],
    ['" & calc & "', '""" & calc & """'],
    ['slash\\"quote', '"slash\\\\""quote"'],
    ["C:\\ends with\\", '"C:\\ends with\\\\"'],
    ["", '""']
  ])("quotes %s for the command prompt", (argument, expected) => {
    const path = "C:\\100% R&D\\agent.bat"
    const launch = windowsLaunchCommand(path, [argument], env, filesOf({}))
    expect(launch.args.at(-1)).toBe(`""C:\\100%%cd:~,% R&D\\agent.bat" ${expected}"`)
  })

  it("finds the command prompt without COMSPEC", () => {
    const launched = (variables: NodeJS.ProcessEnv) =>
      windowsLaunchCommand("C:\\agent.bat", [], variables, filesOf({})).command
    expect(launched({ SystemRoot: "D:\\Windows" })).toBe("D:\\Windows\\System32\\cmd.exe")
    expect(launched({})).toBe("C:\\Windows\\System32\\cmd.exe")
    expect(windowsShimTarget("C:\\agent.bat", filesOf({}))).toBe("C:\\agent.bat")
  })

  it("refuses a line break the command prompt would cut off", () => {
    expect(() => windowsLaunchCommand("C:\\agent.cmd", ["a\nb"], env, filesOf({}))).toThrow(
      "line break"
    )
  })
})

const awkwardArguments = [
  "plain",
  "",
  "two words",
  'say "hi"',
  '" & echo injected & "',
  "a&b|c<d>e^f",
  "%PATH%",
  "100%",
  "!PATH!",
  "C:\\ends with\\",
  'slash\\"quote',
  "(parens) ; , = *"
]

describe.runIf(process.platform === "win32")("running a real command file", () => {
  const printArguments = "process.stdout.write(JSON.stringify(process.argv.slice(2)))"

  it.each([
    ["an npm shim", nodeShim("lib\\print.js")],
    ["a script of its own", lines("@echo off", `"${process.execPath}" "%~dp0lib\\print.js" %*`)]
  ])("passes every argument unchanged through %s", (_name, text) => {
    const directory = mkdtempSync(join(tmpdir(), "codevisor shim-"))
    onTestFinished(() => rmSync(directory, { force: true, recursive: true }))
    mkdirSync(join(directory, "lib"))
    writeFileSync(join(directory, "lib", "print.js"), printArguments)
    const path = join(directory, "agent.cmd")
    writeFileSync(path, text)

    const launch = launchCommand(path, awkwardArguments, {
      ...process.env,
      PATH: dirname(process.execPath)
    })
    const output = execFileSync(launch.command, launch.args, {
      ...launch.options,
      encoding: "utf8"
    })
    expect(JSON.parse(output)).toEqual(awkwardArguments)
  })
})

describe.runIf(process.platform !== "win32")("launching elsewhere", () => {
  it("leaves the command as it is", () => {
    expect(launchCommand("/bin/agent.cmd", ["a"], {})).toEqual({
      command: "/bin/agent.cmd",
      args: ["a"],
      options: {}
    })
    expect(launchTarget("/bin/agent.cmd")).toBe("/bin/agent.cmd")
  })
})
