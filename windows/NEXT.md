# Next

Updated: 2026-12-14. Work is paused; start with [PICKUP.md](PICKUP.md).

## Where we are

M0.1 and M0.2 are done and on fork `main`. Windows CI runs on the fork. Phase
1 is under way: thirty-seven branches, on upstream `858d0056b` or later, and fork `main` follows `acc397c9e`. The server boots
on Windows, serves terminals, finds Claude Code and npm-installed Codex, and
stops cleanly. It can be packaged, installed with a script, start when its
user signs in and update itself.
No chat has run yet (B6).

## In the middle of

- Nothing. Work stopped at a clean point.

## Next three steps

1. Run the whole suite again with all branches merged. The last run, with
   twenty-two, had 665 failing cases (PROGRESS.md).
2. Sort what is left into product bugs, tests to fix, and tests that can't
   run on Windows.
3. Moving between drives, OpenCode's launcher for its Claude provider, and an
   upstream-ready Windows CI job.

## How to work on this machine

- Windows shell: `source windows/scripts/windows-env.sh` (Node, Bun, Python on
  PATH, Turbo remote cache off).
- `bun install`: run with `NoDefaultCurrentDirectoryInExePath` unset
  (`env -u NoDefaultCurrentDirectoryInExePath bun install --frozen-lockfile`).
- Push: commit on Windows, then
  `wsl -d Ubuntu-24.04 -u dev -- bash -l <repo>/windows/scripts/wsl/push.sh <branch>`
  (call it through `powershell.exe -NoProfile -Command "wsl.exe …"` from Git
  Bash). It fetches the branch from this checkout, runs the attribution
  check, and pushes with the real pre-push hook. To replace an amended feature
  branch, pass the commit the fork has now as a second argument. Keep the machine quiet while it runs;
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
