# Progress

Dated devlog. Every claim has the command and its output.

## 2026-12-11: M0.1 Fork and tooling

### Machine

Windows 11 Home Single Language 10.0.26300, AMD64, 16 logical CPUs, 15.4 GB
RAM, 23.8 GB free on C:. The session's account is not an administrator.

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

`.claude/settings.local.json` (attribution off, deny `git push upstream`,
`gh release create`, `.env` reads) and `.claude/agents/{reviewer,scout,test-runner}.md`
are written and listed in `.git/info/exclude`.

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

### Subagent usage

M0.1 used no subagents. `/usage` is a user command and not available from
inside the session; the owner can run it to see the breakdown.

### M0.1 result

Done, except what waits on BLOCKERS B2 (enable Actions), B3 (Spectre libs) and
B5 (Developer Mode), each with a working local substitute.
