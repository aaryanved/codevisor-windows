# Next

Updated: 2026-12-11

## Where we are

M0.1 is done (PROGRESS.md). Fork-only material is on `fork/m0-setup`, being
merged into fork `main` through a fork PR. Starting M0.2.

## In the middle of

M0.2 Windows baseline: the fork-only `windows-fork-ci.yml` and the local full
TypeScript suite on Windows.

## Next three steps

1. Write `.github/workflows/windows-fork-ci.yml` (windows-latest, symlinks
   on, LF checkout, Node 24.21.0, Bun 1.4.2, `bun install`, then the full
   suite with `continue-on-error: true` and the failure list uploaded). It
   cannot run until BLOCKERS B2.
2. Run the suite locally (`bun run test`, `bun run typecheck`, lint and the
   other `check:js` steps) with logs in `tmp/`, and the same in WSL as the
   Linux control.
3. Categorise every Windows-only failure in `windows/BACKLOG.md` by seam and
   file.

## How to work on this machine

- Windows shell: `source windows/scripts/windows-env.sh` (Node, Bun, Python on
  PATH, Turbo remote cache off).
- `bun install`: run with `NoDefaultCurrentDirectoryInExePath` unset
  (`env -u NoDefaultCurrentDirectoryInExePath bun install --frozen-lockfile`).
- Push: commit on Windows, then
  `wsl -d Ubuntu-24.04 -u dev -- bash -l <repo>/windows/scripts/wsl/push.sh <branch>`
  (call it through `powershell.exe -NoProfile -Command "wsl.exe …"` from Git
  Bash). It fetches the branch from this checkout, runs the attribution
  check, and pushes with the real pre-push hook.
- `Directory.Build.rsp` (git-excluded) turns off Spectre mitigation for local
  MSBuild until B3.
- `core.autocrlf=false`, `core.eol=lf` in the repo config.
- `CLAUDE.md` is a hard link to `AGENTS.md` with `skip-worktree` until B5.
  Undo: `git update-index --no-skip-worktree CLAUDE.md && git checkout -- CLAUDE.md`.
- Fork PRs: always `--repo aaryanved/codevisor-windows`.
