# Blockers: things only the owner can do

Work continues on everything that does not depend on these.

## B1. Fill in the brief's inputs

The brief's section 0 placeholders were not filled in. Assumed:
`GITHUB_OWNER = aaryanved` (the fork is `aaryanved/codevisor-windows`), and
`STATUS_WITH_851_LABS = not yet contacted`. Say so if either is
wrong. Nothing is filed on 851-labs' repository until the status is
"terms agreed".

## B2. Enable GitHub Actions on the fork (done 2026-12-13)

Actions runs on the fork. `windows/scripts/disable-upstream-workflows.sh`
turned off upstream's 21 workflows, so only `windows-fork-ci.yml` is active.
Run the script again after an upstream sync that adds a workflow.

## B3. Spectre-mitigated MSVC libraries (admin)

`node-pty`'s `binding.gyp` asks for Spectre-mitigated libraries. They are not
installed, and adding them needs admin rights. Until then, a git-excluded
`Directory.Build.rsp` at the repo root passes `/p:SpectreMitigation=false` to
MSBuild for local builds only. CI (`windows-latest`) has the libraries.

1. Open "Visual Studio Installer" as an administrator.
2. Build Tools 2022 > Modify > Individual components.
3. Tick "MSVC v143 - VS 2022 C++ x64/x86 Spectre-mitigated libs (Latest)" and,
   for ARM64 builds, "MSVC v143 - VS 2022 C++ ARM64/ARM64EC Spectre-mitigated
   libs (Latest)". Also tick "MSVC v143 - VS 2022 C++ ARM64/ARM64EC build
   tools (Latest)" if it is not already installed.
4. Install, then delete `Directory.Build.rsp` from the repo root.

## B4. Driving this PC from the Mac or iPhone app

Needs Codevisor Cloud access and 851-labs' agreement (brief section 2.4).
Phase 1's remote check waits on this.

## B5. Enable Developer Mode (symlinks)

The repo tracks nine symlinks (`CLAUDE.md`, `.claude/skills`,
`packages/ghostty-terminal/GhosttyKit.xcframework` and six Swift source
directories under `packages/swift/ScreenSharing` and
`packages/swift/TranscriptSurface`). Without Developer Mode or admin rights,
Git checks them out as small text files, which breaks `format:check` (on
`CLAUDE.md`) and will break the Swift build in Phase 2.

1. Settings > System > For developers > Developer Mode: On (needs an admin
   prompt).
2. Then run `git config core.symlinks true` and restore
   the links.

## B6. Sign an agent into a Windows test server

With the seam branches merged, the Windows server finds Claude Code
(`readiness: ready`, `C:\Users\ADMIN\.local\bin\claude.exe`, 2.1.322). A fresh
server has no Claude accounts of its own, though, and a chat needs one. I won't
copy this machine's Claude login into a test server unattended. Refreshing
that token could sign you out of Claude Code itself.

Steps when you're at the machine:

1. In the repo, check out the local integration branch: `git checkout fork/integration`.
2. Build and start a server in a scratch data dir:
   `bun x turbo run build --filter=@codevisor/server...`, then
   `CODEVISOR_DATA_DIR=%TEMP%\cv\data CODEVISOR_LOGS_DIR=%TEMP%\cv\logs node apps/server/dist/main.js serve --port 47999`.
3. Sign in to Claude Code on that server through its browser login: from the
   Mac app connected to this PC, or with the `claude-login` method in
   `/v1/harnesses`. Either a throwaway account or an API key works.
4. Tell me it's signed in. I'll run the chat checks: a reply, a follow-up, a
   question, a terminal, and the same for Codex once it's installed.

## B7. PowerShell 7 for testing (optional)

The install script and the command runner are tested on Windows PowerShell 5.1
only, because PowerShell 7 isn't installed here. `install-windows.test.mjs`
also runs on `pwsh` when it is on PATH. To cover it, install PowerShell 7
(`winget install Microsoft.PowerShell`) and say so.
