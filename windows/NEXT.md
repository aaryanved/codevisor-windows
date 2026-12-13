# Next

Updated: 2026-12-13

## Where we are

M0.1 and M0.2 are done (PROGRESS.md); CI waits on B2. Phase 1 is under way.
The server boots on Windows, serves terminals and finds Claude Code. No chat
has run yet (B6). Every branch is rebased onto upstream `858d0056b`.

## In the middle of

- Pushing the six reviewed branches in UPSTREAM_PRS.md through WSL.

## Next three steps

1. Start `.cmd` and `.bat` shims safely, so npm-installed agents such as Codex
   can be found and launched.
2. Signals and graceful stop on Windows, and the runner tests that still fail
   there (`runner-isolation`, `runner-event-crash`, `runner-reaping`).
3. `win32-x64` target for `packages/net`, then the Windows server archive and
   its install script.

## How to work on this machine

- Windows shell: `source windows/scripts/windows-env.sh` (Node, Bun, Python on
  PATH, Turbo remote cache off).
- `bun install`: run with `NoDefaultCurrentDirectoryInExePath` unset
  (`env -u NoDefaultCurrentDirectoryInExePath bun install --frozen-lockfile`).
- Push: commit on Windows, then
  `wsl -d Ubuntu-24.04 -u dev -- bash -l <repo>/windows/scripts/wsl/push.sh <branch>`
  (call it through `powershell.exe -NoProfile -Command "wsl.exe …"` from Git
  Bash). It fetches the branch from this checkout, runs the attribution
  check, and pushes with the real pre-push hook. Keep the machine quiet while it runs;
  the coverage runs are timing-sensitive.
- Fork docs live in the worktree `.claude/worktrees/fork-docs`, so the main
  checkout can stay on an upstream-bound branch.
- Server tests import workspace packages from `dist`. Rebuild with
  `bun x turbo run build --filter=@codevisor/server^...` after changing one.
- `Directory.Build.rsp` (git-excluded) turns off Spectre mitigation for local
  MSBuild until B3. Worktrees under `.claude/worktrees` exceed MSBuild's
  path limit for node-pty; copy `node_modules/node-pty/build/Release` from
  the main checkout instead.
- `core.autocrlf=false`, `core.eol=lf` in the repo config.
- `CLAUDE.md` is a hard link to `AGENTS.md` with `skip-worktree` until B5.
  Undo: `git update-index --no-skip-worktree CLAUDE.md && git checkout -- CLAUDE.md`.
- Fork PRs: always `--repo aaryanved/codevisor-windows`.
