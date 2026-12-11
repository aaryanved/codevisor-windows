# Windows support roadmap

Fork-only. Each milestone ends with: PROGRESS.md (with evidence), NEXT.md and
UPSTREAM_PRS.md updated, the attribution check run, and the milestone merged
into the fork's `main`.

Status keys: `[ ]` not started, `[~]` in progress, `[x]` done (evidence in
PROGRESS.md), `[B]` blocked (see BLOCKERS.md).

## Phase 0: Setup

- [x] **M0.1 Fork and tooling.** Detect toolchains and install what can be
      installed without admin; set the remotes and the mechanical upstream limits;
      local settings and subagents; confirm `.repos/` is not needed; `bun install`;
      build `packages/api` and export `windows/openapi/openapi.json`; disable
      upstream deploy and release workflows on the fork; check lefthook on Windows.
- [ ] **M0.2 Windows baseline.** Fork-only `windows-fork-ci.yml` on
      `windows-latest` running the full TypeScript suite (`continue-on-error`, the
      only allowed use) and uploading the failure list; the same suite locally;
      failures categorised in `BACKLOG.md`.

## Phase 1: Native Windows server

One upstream-ready branch per seam, cut from `upstream/main`, worked from
`BACKLOG.md`:

- [ ] Process trees (`packages/processes`): Job Objects, native enumeration,
      identity as PID plus creation time.
- [ ] Signals: graceful stop through the shutdown path or IPC; hard stop by
      terminating the job.
- [ ] Shells (`packages/terminal/src/shell.ts`,
      `packages/agent-runtime/src/shell-env.ts`): `pwsh`, `powershell`, Git Bash,
      `cmd`; PATH from the user environment.
- [ ] Shell integration: PowerShell scripts for OSC 7, OSC 133 and titles.
- [ ] Runner: keep the fd-3 pipe, `windowsHide`, no signal-based supervision.
- [ ] Paths: drive letters, UNC, case-insensitivity, long paths.
- [ ] File locking: stage-and-swap and retry-on-busy for self-update, runner
      pinning and worktree deletion.
- [ ] File modes: ACL the data dir to the user; mode calls no-ops on Windows.
- [ ] Credentials: Windows Credential Manager where the Keychain is used.
- [ ] Installers: `winget` and vendor PowerShell installers in
      `harness-manager`.
- [ ] Self-update: Windows archive with swap-on-restart.
- [ ] Machine stats, sleep inhibitor, machine icon (`apps/server/src/infra`).
- [ ] Browser automation: Windows Chrome and Edge paths.
- [ ] Native modules: `win32-x64` and `win32-arm64` napi targets for
      `codevisor-net`; `better-sqlite3`, `node-pty`, `sharp`, `ffmpeg-static` load.
- [ ] Packaging: Windows server archive with bundled Node and an install
      script with a logon task.
- [ ] CI: upstream-ready `windows-latest` job in the shape of `ci.yml`.

**Done when:** on Windows 11 the server installs, starts at logon, and runs
Claude Code and Codex chats with terminals; the full TypeScript suite passes on
`windows-latest`; every seam branch has been reviewed. Driving the PC from the
Mac or iPhone app is a BLOCKERS item (needs Cloud access).

## Phase 2: Swift-on-Windows spike (go/no-go)

- [ ] Build `CodevisorProtocol`, `ACPKit`, `MarkdownCore`, `TranscriptKit`,
      `CodevisorClient`, `CodevisorCore` on Windows with the fewest conditional
      sites; record the `Package.swift` approach in an ADR; swift-crypto, a log
      shim, bundled SQLite, a Windows credential store; `codevisor-net-ffi` as a
      Windows DLL through uniffi.
- [ ] HTTP and WebSocket through the transport protocols; one-hour event socket
      run with forced reconnects and no lost or duplicated events.
- [ ] WinUI 3 window (swift-winrt, swift-winui) listing live sessions and
      streaming one transcript.
- [ ] Upstream tests for these packages pass on Windows.
- [ ] Build times, binary size, memory, conditional-site count measured.
- [ ] Decision in `adr/ADR-002-result.md`. On no-go, Phase 3 uses WinUI 3 with
      C# and a client generated from `/v1/openapi.json`.

## Phase 3: Windows client MVP

- [ ] `CodevisorCoreWindows`: local-server lifecycle mirroring
      `CodevisorCoreMac/Server`, credential store, notifications.
- [ ] `apps/windows`: app shell, machine list, sidebar, transcript (markdown on
      `MarkdownCore`, tool calls, diffs, subagent rows, errors; smooth at 2,000
      messages).
- [ ] Interaction: composer with attachments, steering, interrupt; questions
      and permissions; harness and model pickers.
- [ ] Terminal: libghostty-vt with DirectWrite over the terminal socket
      protocol (sequence numbers, replay, resize).
- [ ] Installer, built and not published.

**Done when:** the app runs a full chat with follow-ups, questions and a
terminal on Windows, with tests and screenshots as evidence.

## Phase 4: Parity

- [ ] Worktrees and git review; multi-machine (iroh or direct, no Cloud); a
      WebView2 browser pane with its CDP endpoint handed to the server's
      automation; settings, plugins, MCP, skills, bots, sandboxes, notifications,
      command palette, shortcuts.
- [ ] Screen-sharing viewer, voice, Windows computer-use provider (UI
      Automation).

**Done when:** every macOS feature in `apps/macos/Codevisor/Features/*` is
implemented, recorded as not applicable on Windows, or listed in BLOCKERS.md.
