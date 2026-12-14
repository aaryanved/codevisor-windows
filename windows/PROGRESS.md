# Progress

Dated devlog. Every claim has the command and its output.

## 2026-12-11: M0.1 Fork and tooling

### Machine

Windows 11 Home Single Language 10.0.26300, AMD64, 16 logical CPUs, 15.4 GB
RAM, 23.8 GB free on C:. The account is not an administrator.

### Toolchains

| Tool                      | State                                                                   |
| ------------------------- | ----------------------------------------------------------------------- |
| Git for Windows           | 2.56.0.windows.4                                                        |
| gh                        | 2.103.3, signed in as `aaryanved`                                       |
| Rust                      | rustup 1.29.3, rustc 1.98.1 MSVC (matches `rust-toolchain.toml`)        |
| VS 2022 Build Tools       | MSVC 14.44.35207; no Spectre-mitigated libs (BLOCKERS B3)               |
| Windows SDK               | 10.0.22621.0, 10.0.26100.0                                              |
| Node                      | 24.21.0 installed (portable, SHA-256 verified), matches `.node-version` |
| Bun                       | 1.4.2 installed (portable, SHA-256 verified), matches `packageManager`  |
| Python                    | 3.13.17 installed per-user with winget (node-gyp needs it)              |
| WSL                       | 3.0.5; only the `docker-desktop` distro                                 |
| Swift for Windows         | not installed (Phase 2)                                                 |
| Windows App SDK           | not installed (Phase 2/3)                                               |
| PowerShell 7 (`pwsh`)     | not installed; Windows PowerShell 5.1 present                           |
| Developer Mode / symlinks | off; `ln -s` fails with "Operation not permitted" (BLOCKERS B5)         |

Checksums:

```
node-v24.21.0-win-x64.zip  expected 158f7685…e541  actual 158f7685…e541
bun-windows-x64.zip 1.4.2  expected ce4c1749…6405  actual ce4c1749…6405
```

### Remotes and limits

```
$ git remote -v
origin    https://github.com/aaryanved/codevisor-windows.git (fetch)
origin    https://github.com/aaryanved/codevisor-windows.git (push)
upstream  https://github.com/851-labs/codevisor.git (fetch)
upstream  DISABLED (push)
$ gh repo set-default aaryanved/codevisor-windows
```

Local settings block `git push upstream`, `gh release create` and `.env` reads,
and are listed in `.git/info/exclude`.

Fork `main` and `upstream/main` were both `ca2918173` at the start
(`git rev-list --count HEAD..upstream/main` = 0).

### `.repos/`

`git grep -l '\.repos/'` finds only the ignore lists (`.oxfmtrc.json`,
`.oxlintrc.json`), a hint in `post-checkout-worktree-ready.sh`, the manual
`scripts/vendor-file-icons.mjs`, and the macOS-only Ghostty scripts. No server
or TypeScript build step needs the submodules; they stay uninitialised.

### `bun install` on Windows

Three Windows-only problems, in order:

1. node-gyp found no Python. Fixed by installing Python 3.13 per-user.
2. `'GetCommitHash.bat' is not recognized`: node-pty's winpty gyp file runs
   `cmd /c "cd shared && GetCommitHash.bat"`. The agent shell sets
   `NoDefaultCurrentDirectoryInExePath=1` (not set for the user or machine,
   and not on GitHub runners), so cmd does not search the cwd. Fixed by
   running the install with that variable unset.
3. `MSB8040: Spectre-mitigated libraries are required`: node-pty's
   `binding.gyp` asks for them and the Build Tools lack the component (admin
   to add). A `.targets` override ran too late (the library path had already
   been computed for the `spectre` folder: `LNK1181 delayimp.lib`). A
   git-excluded `Directory.Build.rsp` with `/p:SpectreMitigation=false` sets a
   global property instead, which works. Local only; BLOCKERS B3.

```
$ rm -rf node_modules && env -u NoDefaultCurrentDirectoryInExePath bun install --frozen-lockfile
exit 0
1041 packages installed [55.85s]
```

Native module smoke test (`node native-smoke.cjs` from `apps/server`):

```
better-sqlite3 sqlite 3.53.0
ffmpeg-static exists true
sharp png bytes 97
node-pty exit 0 saw output true
```

Finding for the terminal seam: after the ConPTY child exits, the Node process
does not exit by itself (an open handle keeps the loop alive).

### Line endings

Git for Windows' system config sets `core.autocrlf=true` and upstream has no
`.gitattributes`, so the checkout had CRLF in 10,373 files
(`git ls-files --eol`: `i/lf w/crlf`). Set `core.autocrlf=false` and
`core.eol=lf` in the repo config and rewrote the tracked files:

```
$ git ls-files --eol | awk '{print $2}' | sort | uniq -c
     57 w/
     80 w/-text
  10389 w/lf
    951 w/none
```

Candidate upstream seam: a `.gitattributes` with `* text=auto eol=lf` so
Windows contributors get LF regardless of their Git config.

### Symlinks

Nine tracked symlinks check out as text files without Developer Mode.
`format:check` failed on `CLAUDE.md` (content `AGENTS.md`). Local workaround:
`CLAUDE.md` is a hard link to `AGENTS.md` with `skip-worktree`, until B5.

### OpenAPI

```
$ (cd packages/api && bun run build)   # tsc -b, exit 0
$ node windows/scripts/export-openapi.mjs
wrote …\windows\openapi\openapi.json: 215 paths, 260 operations
```

Matches the assessment at `32d5e76`.

### Lefthook on Windows

- `post-checkout` runs (seen on `git switch -c fork/m0-setup`).
- `pre-push` plan (`node scripts/check.mjs --base=origin/main --lanes=javascript,swift-style`):

```
✓ format:check   1.8s
✓ lint          14.7s
✓ comments:check 44.7s
✓ ratchet:check  0.1s
✓ boundaries     5.5s
✗ dev:scripts:test   tests 148, pass 114, fail 33, skipped 1
```

The 33 failures are upstream script tests that assume POSIX (CI-runner
janitor and bench pairing, lefthook runner, swift-lint and test-swift
wrappers, install-tree checks, ffmpeg cache, command watchdog). They are M0.2
baseline items. Because `dev:scripts:test` always runs, a native-Windows push
cannot pass the hook yet; pushes go through a WSL2 clone (see NEXT.md) rather
than `--no-verify`.

### Workflows on the fork

`gh api repos/aaryanved/codevisor-windows/actions/workflows` returns
`total_count: 0`: GitHub has not registered the fork's workflows (Actions is
dormant on a new fork until the owner enables it in the UI). Upstream's
deploy, release, benchmark and scheduled workflows therefore cannot run.
`windows/scripts/disable-upstream-workflows.sh` disables all of them except
`windows-fork-ci.yml` once they register (BLOCKERS B2). No Turbo remote cache
is configured locally (`TURBO_TOKEN`, `TURBO_API`, `TURBO_TEAM` unset).

### Pushing through WSL2

Native-Windows pushes cannot pass upstream's pre-push hook until the dev-script
tests pass on Windows, and the brief forbids `--no-verify`. Instead:

- Installed Ubuntu 24.04 in WSL2 (`wsl --install -d Ubuntu-24.04 --no-launch`,
  no admin needed), with a normal user `dev`, build tools, Python, `jq`, Node
  24.21.0 and Bun 1.4.2 (both SHA-256 verified), and Swift 6.4.3 through
  swiftly. This matches what upstream's `ubuntu-24.04` CI job has.
- `~/codevisor` in WSL is a clone of the fork, with the Windows checkout as a
  fetch-only remote `win` and upstream push disabled. Git credentials come
  from the Windows `gh` login through interop; no token is stored.
- `windows/scripts/wsl/push.sh <branch>` fetches the branch from the Windows
  checkout, runs the attribution check, then pushes, which runs the real
  pre-push hook on Linux.

Two Linux-environment gaps had to be closed before the hook passed:
`tier2-pair.test.mjs` needs `jq`, and `swift-lint.test.mjs` needs
`libsourcekitdInProc.so` (Swift installed, and `LINUX_SOURCEKIT_LIB_PATH`
pointing at the swiftly toolchain because swiftly's `swift` is a proxy).

```
$ wsl -d Ubuntu-24.04 -u dev -- bash -l push.sh fork/m0-setup
attribution check: clean
  ✓ format:check       1.9s
  ✓ lint              11.7s
  ✓ comments:check     0.6s
  ✓ ratchet:check      0.0s
  ✓ boundaries         3.2s
  ✓ dev:scripts:test   6.5s
✔️ checks (24.09 seconds)
 * [new branch]  fork/m0-setup -> fork/m0-setup
```

After the push, `gh api …/actions/workflows` still reports `total_count: 0`,
so B2 stands.

### M0.1 result

Done, except what waits on BLOCKERS B2 (enable Actions), B3 (Spectre libs) and
B5 (Developer Mode), each with a working local substitute.

## 2026-12-11: M0.2 Windows baseline

### Fork CI

`.github/workflows/windows-fork-ci.yml` runs on `windows-latest`, only in
`aaryanved/codevisor-windows`:

- git is set up with `core.symlinks true`, `autocrlf false` and `eol lf`
  before checkout.
- Node 24.21.0 and Bun 1.4.2; actions are pinned by SHA.
- Every check runs as its own step with `continue-on-error: true`, the one
  allowed use: format, lint, comments, ratchet, boundaries, typecheck, test,
  dev and release script tests.
- A summary step writes the failure list, and `tmp/windows-baseline` is
  uploaded as an artifact.

Tests run with `--env-mode=loose` because Turbo's strict env mode drops
`GITHUB_ACTIONS`, and the junit reporter keys on it.

The workflow cannot run until B2 is resolved; workflows on the fork report
`total_count: 0`.

### Local suite at `ca2918173`

Run with `windows/scripts/baseline.sh`:

| Step                                        | Windows                                  |
| ------------------------------------------- | ---------------------------------------- |
| format, lint, comments, ratchet, boundaries | pass                                     |
| typecheck, typecheck:configs                | pass                                     |
| test (turbo)                                | 27 of 81 tasks fail, 1,078 failing cases |
| dev:scripts:test                            | 33 of 148 fail                           |
| release:scripts:test                        | 57 of 149 fail                           |

Failing cases per package, from `windows/scripts/junit-failures.mjs`:

- server 704, worktrees 88, devtools 71, mcp 42, harness-manager 28, git-hosts 27
- agent-runtime 21, skills 15, automation 12, sandboxes 10, db 8, files 8
- terminal 7, opencode 6, antigravity 6, runner 5, updater 5, processes 4, sync 4, smaller counts elsewhere

Root causes and the files they map to are in `BACKLOG.md`. The largest is git
lookup: about 450 cases, which accounts for every server 422→201 and
"Missing key id" failure.

### Linux control (WSL Ubuntu 24.04, clean `main`)

77 of 81 tasks pass. The four failures all came from the environment:

- no rustup, so the net build failed
- no `zip`, so skills failed
- load-induced timeouts in cloud and server

`zip` and Rust 1.98.1 are now installed by `scripts/wsl/root-extra.sh` and
`scripts/wsl/user-rust.sh`.

### First seams, measured against the baseline

- `windows/find-git`: worktrees went from 88 to 15 failures, all present
  before the change. Server went from 704 to 429 failing tests (156 to 107
  files) after rebuilding `dist`. The new tests fail without the fix.
- `windows/process-table`: processes runs 39 passing and 3 failing on
  Windows. All 3 failures were there before: two expect a SIGTERM handler,
  one reads the cwd. On Linux, 41 pass and 1 is skipped, with coverage at
  83.04% statements and 82.32% lines. Toolhelp enumeration measured 56 ms for
  335 processes (ADR-006).
- `windows/default-shell`: terminal went
  from 7 to 7 failing with 5 new passing tests. agent-runtime went from 21 to
  16 failing. The new tests fail against the old sources (4 of 5 terminal,
  2 of 2 agent-runtime). On the real machine, `resolveShellEnv()` takes
  about 750 ms and returns a single `PATH` key with the registry entries
  first.

### M0.2 result

Done locally. The CI half waits on B2.

## 2026-12-11: First server boot on Windows

I booted the real server from a local integration branch, `fork/integration`
(never pushed). It merges every seam branch.

```
CODEVISOR_DATA_DIR=<scratch>/data CODEVISOR_LOGS_DIR=<scratch>/logs node apps/server/dist/main.js serve --port 47999
```

### Boot without `windows/runner-pipe`

The server hangs at the `initializingServices` startup stage. Trace lines added
to the built `serve.js` show it waiting on `runner.restored`. A probe of the
runner's fd-3 pipe found the cause: when the child had written first, the
parent's messages never reached it.

```
--- pipe        parent got "hello-from-child\n"            (no echo)
--- overlapped  parent got "hello-from-child\n"
                parent got "echo:ping\n"
```

The fix is `windows/runner-pipe`, which spawns the runner with an `"overlapped"`
fd 3 and `windowsHide`. Its test passes with the fix; with `"pipe"` restored
it fails with `Test timed out in 5000ms`.

### Boot with every seam

```
[startup …] checkingHealth starting (28730 ms)
[startup …] ready ready (28883 ms)
Codevisor server listening at http://127.0.0.1:47999
GET /v1/health → {"ok":true,"database":"ready","git":"ready",…}
```

Terminal over the API: `POST /v1/terminals` → websocket `input` frames.

- With `SHELL` inherited from Git Bash, the terminal runs bash:
  `CODEVISOR-42`, `git version 2.56.0.windows.4`, `/c/Users/ADMIN`.
- With `SHELL` unset, the server's default shell is Windows PowerShell 5.1:
  `PS-42`, `Desktop`, `C:\Users\ADMIN\Desktop`, git found.

Runtime import time varied between runs: 3.9 s, 5.3 s, 26.5 s and 0.8 s to
`acquiringDatabase`. The total boot ranged from 5.6 s to 28.9 s. Cold module
loading, probably Defender scanning `node_modules`, is the suspect. The
bundled server archive will be measured in the packaging seam.

### Harness detection

`GET /v1/harnesses` showed every agent as "CLI not found on PATH", although
`C:\Users\ADMIN\.local\bin\claude.exe` is on PATH. `locateExecutableOnPath`
split PATH on `:` and only looked for extensionless files. The fix is
`windows/find-executables`.

- agent-runtime on Windows went from 21 failed / 239 passed to 20 failed /
  257 passed, with 17 new tests. Every remaining failure is in the baseline.
- The adapter-acp locator test now passes. Its one remaining failure
  (`prompt.test.ts`) is in the baseline.

### Reviews

- `windows/process-table`: NOT READY, with two findings. A start time that
  can't be read kept a stale parent link, and a PID could be reused between
  the snapshot and the time read. Both are fixed: the parent link is kept only
  when both times are known and in order, and the clock is read before the
  snapshot so rows born after it are dropped. The new tests fail against the
  old core (2 of 3). A median table read takes 27.9 ms for 329 processes.
- `windows/default-shell`: NEEDS CHANGES, with findings on registry
  variables, non-ASCII output, duplicate PATH keys and quoted entries. All are
  fixed. The registry is now read with one PowerShell call
  that emits UTF-8 JSON; `resolveShellEnv` takes about 450–1160 ms, up from
  125–514 ms. Tests: terminal 7 failed / 184 passed, agent-runtime 16 failed /
  254 passed. The new tests fail against the old sources.
- `windows/release-file-handles`: READY. The optional hardening is applied:
  the close in `onError` is wrapped in `Effect.ignoreCause`, so a failing close
  can't replace the original error.

## 2026-12-13: Review fixes after the first boot

This corrects the 2026-12-11 entries above where the branches changed after
review.

- `windows/runner-pipe` is now only the `"overlapped"` change. `windowsHide`
  and the test added for it are gone. On Windows the server's
  `runner-backlog.test.ts` times out after 30 s with `"pipe"` and passes with
  `"overlapped"`. `runner-isolation` and `runner-event-crash` still have 4
  failing tests with the fix; those are separate Windows problems.
- `windows/find-executables` no longer uses PATHEXT. It finds `.com` and
  `.exe` files only, because Node refuses to start `.cmd` and `.bat` files
  without a shell. With it merged, `GET /v1/harnesses` reports Claude Code as
  `ready` at `C:\Users\ADMIN\.local\bin\claude.exe`.
- `windows/default-shell` had a second review, which found that `REG_SZ`
  values containing `%` were expanded. They are now kept literal. 45 of 45
  shell-env tests pass on Windows, including one that reads the real
  registry. 14 of them fail on the previous sources, mostly because the
  registry JSON changed shape.
- No chat has run on Windows yet (BLOCKERS B6).

### Upstream sync

Merged upstream `858d0056b` (5 commits) into the fork and rebased all six
branches onto it. Each branch's patch id, leaving out `bun.lock`, is the same
before and after.

### Why the WSL pushes failed

None of the failures came from the branches:

| Failure                                                       | Cause                                                             | Fix                                                          |
| ------------------------------------------------------------- | ----------------------------------------------------------------- | ------------------------------------------------------------ |
| server `orphan-sweep`                                         | swiftly's bash-only line in `~/.profile` broke every `sh -l`      | guarded in `user-swift.sh`                                   |
| net coverage                                                  | `cargo-zigbuild` missing                                          | `user-rust.sh` installs upstream's pinned versions           |
| db (3 tests over 5 s), server `transcript-stress` (over 30 s) | slow writes on the WSL disk                                       | `root-extra.sh` mounts `/tmp` in memory                      |
| net build killed, many server and cloud timeouts              | WSL has 7.6 GB for 16 cores, so parallel suites ran out of memory | `push.sh` and `ff-main.sh` run on 6 cores with 2 Turbo tasks |

The same three db tests fail on clean upstream:

```
clean main: db      TMPDIR=/tmp         3 failed | 358 passed (361)   34.41s
clean main: db      TMPDIR=/dev/shm/cv           361 passed (361)      9.44s
```

The attribution check in `push.sh` now skips commits that are already in
`upstream/main`.

## 2026-12-13: Agents from npm shims and a clean stop

- Fork `main` now has the M0.2 docs and upstream `858d0056b` (fork PR #2),
  pushed through the full pre-push checks.
- `windows/command-shims`: Codex 0.177.4, installed with npm into a scratch
  folder, starts through our Codex adapter and answers `initialize` in 411 ms.
  Closing it ends both its processes. `npx.cmd` runs through the cmd.exe
  path. Twelve awkward arguments, including `" & echo injected & "` and
  `%PATH%`, arrive unchanged through a real npm shim and a plain batch file.
- A server built from branches 1 to 8 on the new upstream base reports
  Claude Code 2.1.322 and Codex 0.177.4 as `ready`.
- `windows/graceful-stop`: `codevisor start` and `codevisor stop` work against
  a real server. Its log ends with "Codevisor server shutting down (requested
  by client)" and no process is left running.
- Startup took about 37 s on two boots while other builds were running. Most
  of one was spent loading the runtime (34 s); another boot took 7.4 s.
- Both agents are still signed out, so no chat has run (BLOCKERS B6).
- Suites rerun per branch, each in its own checkout. default-shell: terminal 7
  failed / 184 passed, as before. command-shims against its base
  (find-executables), nine packages: no test fails that passed before.
  harness-manager still has 51 failures on both.
- A killed runner on Windows: the runner's tracked processes are stopped, and
  its other direct children end with it, because Node puts them in a job
  object. A planned change to find more leftovers by parent PID was dropped.
  It would only have added detached programs, which macOS and Linux leave
  running too. The test now runs on Windows (`windows/runner-reaping-test`).
- First Windows CI run on the fork: 1,006 failing vitest cases without our
  branches (BACKLOG).

## 2026-12-13: Installing agents

- `windows/install-agents`: Pi's npm package installs into a scratch folder
  through the same function the server uses (121 packages, exit 0).
- The first version ran the vendors' PowerShell installers. Defender blocked
  it, so it was dropped (DECISIONS_FOR_REVIEW D8).
- harness-manager on Windows: 37 failed / 269 passed, down from 51 failures on
  the base. 14 of those were tests that set up Unix files.

## 2026-12-13: Updating agents and the native tunnel

- `windows/update-agents`: a real npm uninstall through the lifecycle manager
  removed Pi (121 packages) from a scratch folder.
- `windows/native-tunnel`: the Rust addon compiles with MSVC (7 min the first
  time) and loads in Node. Two endpoints connect in its tests.
- A server built from all thirteen branches starts and stops cleanly with no
  process left behind. It reports Codex 0.177.4 as an npm install that is up to
  date, Claude Code 2.1.322 with 2.1.346 available, npm for Pi and OpenCode, uv
  for OpenHands, and only a hint for Cursor and Antigravity.
- Startup took 95 s while the pre-push checks ran and 19 s on the next boot.

## 2026-12-13: Commands from other machines, and a Windows server archive

- `windows/exec-commands`: five tests run real commands in Windows PowerShell
  5.1. Review found that a successful command writing to stderr with `2>&1`
  was reported as failed, and that a timed-out command could hang for 40 s
  while a leftover program held its output. Both were reproduced and fixed.
  PowerShell 7 isn't installed here and wasn't tested.
- `windows/server-archive`: `build-server-runtime.sh` and
  `build-server-archive.sh` run on Windows and make a 146 MB
  `codevisor-server-win32-x64.tar.gz`. Its smoke test passes.
- The archive was built from all fifteen branches and installed into a folder
  with a space in its name, using the install script in progress:

```
install exit 0   (26 s)
Codevisor server is running on port 47999 (pid 9076)
{"ok":true,"version":"0.0.0-win","database":"ready","git":"ready", …}
GET /v1/bot-mascots/rive -> 200, 5260097 bytes
```

- Installing again over the running server stopped it, replaced it and started
  the new one (115 s). `codevisor stop` then exited 0.
- First start 68 s, later start 11 s.

## 2026-12-13: Installing, stopping and updating the server

- `windows/install-script`: 16 tests on Windows PowerShell 5.1. The first
  version failed 7 of the 13 tests written after its review, among them one
  where it would have ended an unrelated program with a reused process id.
  Real installs, and upgrades over a running server, work.
- `windows/terminal-hang-up`: found by the Windows isolation test. With a
  terminal open, the runner's shutdown stopped at "Signals not supported on
  windows", so sessions weren't closed and processes weren't cleaned up.
- `windows/runner-tests`: programs the runner starts can't see its connection
  to the server on Windows. Making the pipe inheritable on purpose fails the
  test.
- `windows/self-update`: a server built from all nineteen branches updated
  itself from a local feed, with every other address blocked:

```
Updating 0.0.0-win → 0.0.1
Codevisor server updated to 0.0.1
real 1m29.893s, exit 0
```

The replaced version was gone 25 s later. The review fixes made after that
run (unique folder names, renames tried again) are covered by tests but not
yet by another real update.

- One of those tests timed out once at 5 s and then passed six times in about
  0.4 s. The cause wasn't found. It now has a 30 s limit.

## 2026-12-13: No windows, reused process ids and starting at sign-in

- `windows/hidden-console`: one server start used to open 13 terminal windows.
  Its review found that a blocked `cmd.exe` would have stopped the server from
  starting. Fixing the tests then showed that a Ctrl+Break sent by any program
  in the shared console ended the server, because attaching drops the handler
  Node registers at startup. Each fix has a test that fails without it.
- `windows/stale-server-pid`: `codevisor start`, `stop` and `restart` compare
  the process's start time with the time `server.pid` was written.
- `windows/start-at-logon`: the install script adds a sign-in task without
  admin rights. A test found that a task Windows refused was reported as added.
- A real run with a server built from all twenty-two branches, with the sign-in
  task started by hand instead of by signing in. `server.pid` named another
  program, as it can after a reboot:

```
install exit 0, "codevisor-server starts when you sign in to Windows"
server.pid names other program 25160
{"ok":true,"version":"0.0.0-win", … ,"processId":26444}
new windows: 0   (60 s, start and agent checks)
stop exit 0, process 25160 still running
Updating 0.0.0-win → 0.0.1
Codevisor server updated to 0.0.1   (1m8.754s, exit 0)
after 25 s the replaced version is gone
```

This also repeats the real update with the review fixes in
`windows/self-update`. Signing out and in for real, and a reboot, are not
tested.

## 2026-12-14: The whole suite with every branch, and Windows paths

- The vitest suite on Windows with the first twenty-two branches merged: 665
  failing cases, down from 1,078 (673 s). Per package: server 378 (was 704),
  devtools 70, mcp 42, harness-manager 35, git-hosts 27, the rest 15 or fewer
  each. About 129 need Developer Mode for symlinks and at least 46 are Linux
  desktops. Many others use shell scripts as stand-in programs or write `/` in
  paths they compare.
- `windows/absolute-paths`: sorting those failures showed that browsing
  folders, uploading, renaming and deleting refused every `C:\` path. Three more
  bugs turned up on the way:
  - A `file://host/…` link made the server contact that machine. macOS and
    Linux refuse such a link, and Windows now does too.
  - The home folder could be deleted through `\\?\C:\Users\…`. Found by the
    review.
  - Uploading to the root of a drive failed, because Windows doesn't allow
    making a folder that is a drive's root.
- `windows/delete-worktrees`: archived worktrees were never deleted on
  Windows. Deleting retries while a program still holds the folder: one held
  for 0.7 s was deleted after 1.2 s.

The suite has not been run again with these two branches merged, only the
tests of the code they change.

## 2026-12-14: Names, copies, Git tools, browsing and PowerShell

Each was tried for real on this machine as well as in tests.

- `windows/path-names`: names and roots are read from Windows paths.
- `windows/portable-paths`: `.env` files in subfolders and chat folders are
  copied from Windows to other machines.
- `windows/git-host-clis`: installed gh 2.107.0 in 2.1 s and glab 1.139.0 in
  3.9 s; 25 of 25 repeat installs worked. `gh` shows its sign-in code and
  cancels cleanly. No account was signed in.
- `windows/managed-browser`: Edge starts, loads a page and closes with exit
  code 0, leaving nothing running. It reports a normal user agent. Chrome isn't
  installed here, so only its location is tested.
- `windows/gpu-load`: reads load and memory from an RTX 3050 Ti.
- `windows/powershell-integration`: a terminal's title is the running command
  and clears when it ends, and the folder is saved for restarts. `cmd /c exit 7`
  reports 7 and a failed cmdlet reports 1. Tested on Windows PowerShell 5.1
  only (B7).

Looking at why the remaining tests fail turned up three more product bugs:

- `windows/renew-sign-ins`: renewing a shared sign-in always failed with
  `EPERM: operation not permitted, fsync`. Agents, MCP servers and plugins
  would have stopped working when their first token ran out.
- `windows/share-account-folders`: Pi, OpenCode and Grok chats that use a
  shared sign-in failed to start without Developer Mode.
- `windows/home-folder`: a dozen places read `HOME`, which Windows doesn't
  set, and skipped the user's settings. The review found that the first
  version could have deleted an Antigravity account's settings, so it is now
  stacked on the branch above.
- `windows/share-account-folders` was rewritten after its reviews. Hard links
  could lose an edit or keep old settings, so files are now copied (D11).
  Windows also refused 168 of 2,400 renames over a file that a hard link had
  just put in place, and none of 2,400 over a plainly written file. Saving
  files elsewhere in the app is not affected: 23,000 such saves all worked.

## 2026-12-14: Grok, renames and uploads

- `windows/grok-sign-in`: read in Grok's source that it runs the token command
  with `cmd /C`. The batch file works from folders with spaces, accents,
  brackets, apostrophes and Japanese names. With `HTTP_PROXY` set, curl sent
  the request and its key to the proxy; it no longer does. Not tried with a real
  Grok (B6).
- `windows/rename-conflicts`: renaming could silently replace another file.
  Windows file ids don't fit in a JavaScript number, and files made one after
  another can round to the same one. In a folder of 3,000 new files, the app's
  own rename overwrote all 98 that clashed.
- `windows/upload-conflicts`: uploading over a folder says something is in the
  way.
- The first push of `windows/share-account-folders` failed although all 2,783
  server tests passed: vitest reported an error of its own while closing a
  worker, with builds running on the same machine. Pushed again on a quiet one.

## 2026-12-14: Paused

Work stopped at the owner's request. PICKUP.md says what exists, what is
verified and where to start again. All 37 branches build and typecheck when
merged together (67 of 67 tasks); the whole test suite has not been run on them.
