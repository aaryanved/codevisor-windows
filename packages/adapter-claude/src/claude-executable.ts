import { spawn } from "node:child_process"

import type { Options as ClaudeOptions } from "@anthropic-ai/claude-agent-sdk"
import { launchCommand, launchTarget, needsCommandPrompt } from "@codevisor/agent-runtime"

export const claudeExecutable = (
  claudePath: string
): Pick<ClaudeOptions, "pathToClaudeCodeExecutable" | "spawnClaudeCodeProcess"> => ({
  pathToClaudeCodeExecutable: launchTarget(claudePath),
  ...(needsCommandPrompt(claudePath) ? { spawnClaudeCodeProcess } : {})
})

const spawnClaudeCodeProcess: NonNullable<ClaudeOptions["spawnClaudeCodeProcess"]> = ({
  command,
  args,
  cwd,
  env,
  signal
}) => {
  const launch = launchCommand(command, args, env)
  return spawn(launch.command, launch.args, {
    ...launch.options,
    ...(cwd === undefined ? {} : { cwd }),
    env,
    signal,
    stdio: ["pipe", "pipe", "ignore"],
    windowsHide: true
  })
}
