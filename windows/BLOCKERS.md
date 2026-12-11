# Blockers: things only the owner can do

Work continues on everything that does not depend on these.

## B1. Fill in the brief's inputs

The brief's section 0 placeholders were not filled in. Assumed:
`GITHUB_OWNER = aaryanved` (the fork is `aaryanved/codevisor-windows`), and
`STATUS_WITH_851_LABS = not yet contacted`. Tell the session if either is
wrong. Nothing is filed on 851-labs' repository until the status is
"terms agreed".

## B2. Enable GitHub Actions on the fork

GitHub keeps workflows on a new fork dormant until the owner enables them, and
there is no API for that step.

1. Open https://github.com/aaryanved/codevisor-windows/actions
2. Click "I understand my workflows, go ahead and enable them".
3. Then run `bash windows/scripts/disable-upstream-workflows.sh` (or ask the
   session to) so only `windows-fork-ci.yml` stays enabled. Deploy and
   release workflows would otherwise trigger on pushes to `main`; they would
   fail without 851-labs' secrets, but they must not run at all.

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
2. Tell the session; it will run `git config core.symlinks true` and restore
   the links.
