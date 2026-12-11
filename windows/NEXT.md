# Next

Updated: 2026-12-11

## Where we are

M0.1 (fork and tooling), on branch `fork/m0-setup` (cut from fork `main` =
upstream `ca2918173`).

Done: toolchain detection and installs, remotes and upstream push disabled,
`gh` default repo, local settings and subagents, `.repos/` not needed,
`bun install` working, `packages/api` built, OpenAPI exported, fork docs,
lefthook pre-commit and pre-push run on Windows (pre-push fails only on
upstream's `dev:scripts:test`, 33 of 148 tests: baseline for M0.2).

## In the middle of

Pushing from this machine: the pre-push hook cannot pass natively until the
dev-script tests pass on Windows, and the brief forbids `--no-verify`. Setting
up an Ubuntu WSL2 clone (`~/codevisor`) that fetches branches from this
checkout and pushes them, so the hook runs in its supported Linux environment.
The same clone verifies that upstream branches leave Linux behaviour
unchanged.

## Next three steps

1. Install Ubuntu 24.04 in WSL2, Node 24.21.0 and Bun 1.4.2 there, clone the
   fork, wire a push credential through Windows `gh`, push `fork/m0-setup`.
2. Merge `fork/m0-setup` into fork `main`; check whether the push registered
   the workflows and run `windows/scripts/disable-upstream-workflows.sh`
   (else B2 in BLOCKERS.md).
3. M0.2: `windows-fork-ci.yml` and the local full-suite baseline into
   `BACKLOG.md`.

## Local environment notes (this machine)

- `source` the env file in the session scratchpad or prepend
  `%LOCALAPPDATA%\Programs\node-v24.21.0-win-x64`,
  `%LOCALAPPDATA%\Programs\bun-1.4.2\bun-windows-x64` and Python 3.13 to PATH.
- Run `bun install` with `NoDefaultCurrentDirectoryInExePath` unset (the
  agent shell sets it; node-pty's winpty build calls a `.bat` from its cwd).
- `Directory.Build.rsp` (git-excluded) turns off Spectre mitigation for local
  MSBuild until B3 is resolved.
- `core.autocrlf=false`, `core.eol=lf` in the repo config; working tree is LF.
- `CLAUDE.md` is a hard link to `AGENTS.md` with `skip-worktree` set, because
  symlinks need Developer Mode (B5). Undo with
  `git update-index --no-skip-worktree CLAUDE.md && git checkout -- CLAUDE.md`
  once symlinks work.
