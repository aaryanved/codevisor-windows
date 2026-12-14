# Windows backlog

Baseline from 2026-12-11 on Windows 11 (local, upstream `ca2918173`). Raw data
is in `tmp/windows-baseline/` (not committed): `outcomes.txt`,
`vitest-failures.tsv` (package, file, test, first error line), and each step's
log. Regenerate with `bash windows/scripts/baseline.sh`.

## Step outcomes

| Step                   | Windows                          | Linux (WSL, same commit) |
| ---------------------- | -------------------------------- | ------------------------ |
| `format:check`         | pass                             | pass                     |
| `lint`                 | pass (upstream code)             | pass                     |
| `comments:check`       | pass                             | pass                     |
| `ratchet:check`        | pass                             | pass                     |
| `boundaries`           | pass                             | pass                     |
| `typecheck`            | pass                             | pass                     |
| `typecheck:configs`    | pass                             | pass                     |
| `test` (vitest, turbo) | 27 of 81 tasks fail, 1,078 cases | not yet run              |
| `dev:scripts:test`     | 33 of 148 fail                   | pass                     |
| `release:scripts:test` | 57 of 149 fail                   | not yet run              |

Failing vitest cases per package: server 704, worktrees 88, devtools 71, mcp
42, harness-manager 28, git-hosts 27, agent-runtime 21, skills 15, automation
12, sandboxes 10, db 8, files 8, adapter-opencode 6, adapter-antigravity 6,
runner 5, updater 5, processes 4, sync 4, terminal 7, adapter-acp 2,
adapter-cursor 2, adapter-codex 1, adapter-grok-build 1, adapter-muse 1. Plus
`net`, `cloud` and `realtime`, which fail before writing a report.

### Fork CI (windows-latest, 2026-12-13, upstream `858d0056b`)

The clean GitHub runner, without our branches: 1,006 failing vitest cases, 31
failing dev script tests and 68 failing release script tests. Format, lint,
comments, ratchet, boundaries and both typechecks pass. Per package: server
625, worktrees 89, devtools 71, harness-manager 51, mcp 40, git-hosts 27,
agent-runtime 19, automation 12, sandboxes 10, skills 10, db 8, files 7,
terminal 7, adapter-opencode 6, runner 5, adapter-antigravity 4, processes 4,
updater 3, adapter-acp 2, adapter-cursor 2, adapter-codex 1,
adapter-grok-build 1, adapter-muse 1, sync 1. The job itself always ends
green, so read its summary.

## Root causes, mapped to seams

Ordered by how many failures each one explains. "Env" items are this
machine's setup, not code.

### 1. Git lookup (seam: paths/executables) — about 450 cases

`packages/worktrees/src/git-installation.ts` `gitCandidates` splits `PATH` on
`:` and joins `git` without an extension, so Git for Windows is never found
and `gitExecutable()` throws `GitMissingError` ("Git isn't installed on this
machine", 55 direct). The server maps `GitError` to 422
(`apps/server/src/server-http.ts`), which is the 222 `expected 422 to be 201`
failures across `apps/server/src/routes/*` and the 98 `Missing key at ["id"]`
decode failures that follow them. Fix: split on the platform's delimiter and
look for `git.exe` on win32; read the PATH variable case-insensitively on
win32 (a spread of `process.env` has `Path`, not `PATH`).

### 2. Symlinks (env, B5) — 128 cases

`EPERM: operation not permitted, symlink` in tests that create symlinks
(skills, mcp, worktrees, devtools tree-hash, server plugins). Needs Developer
Mode locally; GitHub's Windows runners allow symlinks. Re-check on CI before
treating any as code.

### 3. File locking (seam: file locking) — 32+ cases

`EPERM, Permission denied: \\?\…` when removing a temp directory while a
SQLite database or another handle is still open
(`auto-resume-scheduler`, `auto-resume-account-switch`, `archive-retention`,
`packages/db` `session-turn-retire`, `transcript-state`, `data-upgrades`).
Some are test cleanup order (close before remove), some are product code that
deletes open files.

### 4. Unix domain sockets (seam: IPC) — about 30 cases

`listen EACCES … /tmp/…` (`automation/computer-use-bridge`) and timeouts in
`apps/server/src/routes/private-socket.test.ts` (13). Windows needs named
pipes (`\\.\pipe\…`) where the code builds a socket path.

### 5. Shell and process spawning (seams: shells, processes, signals) — about 60 cases

- `spawn /bin/sh ENOENT` (7), `spawn EFTYPE` (6: spawning a `.sh` or
  shebang script directly), `spawn npx ENOENT` (`scripts/net-artifact.mjs`;
  `.cmd` shims need `shell` or the `.cmd` name).
- Test fakes written as shell scripts: `No sleep for fake CLI scripts` (18 in
  `packages/git-hosts`), `expected [ { command: 'sh', … } ]` (4), fake
  executables under `harness-manager`, `sandboxes/image-setup`.
- `packages/processes` (4) and `terminal-manager-restart` (1): `ps`-based
  process table and POSIX signals.
- `runner-isolation` timeouts (2).

### 6. GNU tar and drive letters (seam: packaging) — 27+ cases

`tar (child): Cannot connect to C: resolve failed`: Git Bash's GNU tar reads
`C:\…` as `host:path`. Hits `scripts/release/install*.test.mjs` (47) and
`packages/updater`, `devtools/dev-server-archive`. Use `--force-local`, or
the Windows `tar.exe` (bsdtar), or Node streams.

### 7. Path shape assumptions (seam: paths)

`expected { PATH: '/usr/bin', … }` (7, shell env), `expected undefined to be
'<path>'` (3), `\home\u\.claude.json does not exist` (4, POSIX home in a
fixture joined with `path.join`), `ENOENT … open` (8). To be split per file
once item 1 is fixed.

### 8. Linux-only features (not applicable on Windows, decide per test)

`The desktop didn't start` (46: `apps/server/src/desktop/*`, Linux VNC
desktops), `screen-sharing-vnc` (11), `vnc-displays` (9), `vnc-relays` (4),
`linux-data-migration` (12), `machine-enrollment-ssh` (3). These describe
features that only exist on Linux; the Windows decision is whether the server
reports them unavailable (and tests assert that), not to skip.

### 9. macOS/Linux build tooling (not applicable on Windows)

`devtools` `xcodebuild-run`, `ghostty-artifact`, `net-artifact`; scripts
`swift-lint` ("no win32-x64 build"), `test-swift`, `swift-stall`,
`screenshots*`, `codesign-with-timestamp-retry`, `ios-*`, `build-macos-xcode`,
`macos-browser-artifact`. Release tooling for Apple platforms; a Windows CI
job runs the server and package lanes, not these.

### 10. Env on this machine

`jq: command not found` (tier2-pair, 9), Python Store alias for `python3`,
lefthook runner tests that assume `sh` semantics (3).

### 11. Not yet diagnosed

- `apps/cloud`: vitest "No test files found" for `test/**/*.test.ts` on
  Windows.
- `apps/realtime` `realtime-ops-cli.test.ts` (2).
- Remaining single-digit clusters after items 1–7 are fixed.

### 12. Found while starting agents from command files

- `packages/adapter-opencode/src/claude-agent.ts` starts Claude for OpenCode
  through a `/bin/sh` launcher script.
- Agents installed with uv, and Claude Code and Codex from their own Windows
  installers, can't be uninstalled from the app yet. uv copies its programs on
  Windows instead of linking them.
- The dev relay (`ensureRelayBinary`) has no Windows build pinned; iroh ships
  it as a zip.
- Cancelling an install ends only cmd.exe. Needs 10 in UPSTREAM_PRS.md.
- uv puts tools in `~/.local/bin`, which the Windows lookup searches only when
  it is on PATH, so an agent installed with uv can still show as missing.
- A sign-in status check or sign-out that times out (`defaultExecFile` in
  `harness-auth-support.ts`) ends only cmd.exe and leaves the agent behind it
  running. Needs 7 and 10 in UPSTREAM_PRS.md.
- A command sent from another machine that times out is reported at once, but a
  program it started outside its own process tree keeps running.
- The first start after installing the archive took 68 s here and later ones
  11 s. `codevisor start` gives up after 60 tries, so a slower PC could report
  a failure while the server is still coming up.
- `codevisor update` has no Windows archive to fetch until upstream publishes
  `win32-x64`.
- The sign-in task can't be added for a data folder whose name has characters
  outside the PC's console code page. The install script says so and goes on.
- `*-test-support.js` files ship in the server runtime on every platform and
  need vitest, which isn't there. Nothing loads them.
- `plugin-event-routes.test.ts` "labels delivered events" takes 8 to 24 s of
  its 30 s limit during the pre-push checks here and timed out once. It passes
  six times out of six alone, on our branch and on upstream's.
- Known limit: cmd.exe can't start in a UNC folder such as
  `\\wsl.localhost\…` and falls back to `C:\Windows`. npm shims are not
  affected, because they don't go through cmd.exe.

### 13. Found while accepting Windows paths

- Uploading over a folder says "Permission denied" instead of "Something is in
  the way".
- The folder list has no way to get from `C:\` to another drive.
- `~\` isn't read as the home folder, only `~/` is.
- The clone tests build `file://` addresses by hand from a Windows path, which
  aren't valid. They need `pathToFileURL`. Nothing is wrong in the product.
- `/v1/fs/file` opens `\\host\share\…` when a client asks for it, which a
  person may want. A Windows client must not load such a link from a reply
  without a click.
- `~/` in fallback paths for agents, OpenCode's own folder and the uninstall
  paths still read only `HOME` (`executable-locator.ts`, `binary.ts` in
  `adapter-opencode`, `harness-lifecycle-uninstall.ts`).
- An account's folder that the user replaces with a file of the same name keeps
  its old junction, so the account sees neither.
- If Muse or Antigravity ever keeps a database as a loose file in the folders
  accounts share, copying it could separate it from its `-wal` file.
- OpenCode's Claude provider doesn't start for a linked account. Its launcher
  is a shell script, and the SDK starts the launcher directly, so on Windows it
  has to be an `.exe`, or a `.js` that needs `node` or `bun` on PATH.
- Grok can't renew a shared sign-in when the path to the app's data contains
  `&`, `^` or `%NAME%`, because it passes the script's path to cmd unquoted.
- Junctions can't point to a network drive, so an account can't share folders
  from a home folder kept on one.
- Two Antigravity tests have macOS paths written in.
- `.\skills` isn't read as a relative skill source, only `./skills` is.
- An app-installed `gh` or `glab` works in the app but isn't on agents' PATH.
  macOS and Linux link it into `~/.local/bin`; Windows has no such folder.
- The browser extension isn't offered on Windows. It needs registry entries
  and a Chrome to test with. Managed browsing works.
- GitLab's sign-in code isn't shown on any platform: `parseDeviceCode` expects
  a dash and GitLab's codes have none. An upstream bug, left out of the Windows
  branches.

## Order of work

1. Git lookup on Windows (item 1) — first upstream branch.
2. Re-run the baseline; re-cluster what remains.
3. Shell resolution and spawning (item 5), process trees and signals (item 5,
   ADR-006 for the native approach), runner `windowsHide`.
4. IPC paths (item 4), file locking (item 3), tar (item 6), paths (item 7).
5. Linux-only features report unavailable on Windows (item 8).
6. `.gitattributes` for LF line endings.
7. upstream's `setup-node` action sets `npm_config_nodedir` to the parent of
   the Node install on Windows (`dirname(dirname(node.exe))`); fix in the CI
   branch.
