# Pick up here

Work stopped on purpose on 2026-12-14, at a clean point. Read this first, then
the files it points to.

## In short

- Phase 1 of 4, a native Windows server, is most of the way there. The Windows
  app itself (phases 2 to 4 in ROADMAP.md) has not been started.
- The work is 37 small branches named `windows/*`. Each covers one thing, has
  been reviewed, and is meant to become one pull request.
- Nothing has been sent to 851-labs. That waits until terms are agreed
  (UPSTREAM.md).
- No agent chat has run on Windows yet. It is the biggest unknown.

## What works on Windows

Each was tried on this PC unless it says otherwise. Evidence is in PROGRESS.md.

- The server starts, stops cleanly, and leaves no programs running.
- It can be packaged, installed with a PowerShell script, start when its user
  signs in, and update itself.
- Terminals open in PowerShell, with the folder and running command followed.
  Only Windows PowerShell 5.1 was tested.
- Claude Code and npm-installed Codex are found. Agents can be installed,
  updated and removed.
- The GitHub and GitLab command-line tools install. No account was signed in.
- Agents can browse with Edge. Chrome is supported but was not installed here.
- `C:\` paths work in file browsing, uploads, renames, bots and links.
- Archived worktrees are deleted. Projects copy from Windows to other machines.
- Shared sign-ins are saved when renewed, and extra accounts get the user's
  settings. Tested with stand-in accounts, not real ones.

## What is in the repository

| Where                             | What                                                                                                                    |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `main` on the fork                | Upstream `acc397c9e` plus `windows/`, the fork's README and its CI workflow. None of the 37 branches are merged into it |
| `windows/*` branches              | The product changes, listed in UPSTREAM_PRS.md                                                                          |
| `windows/PICKUP.md`               | This file                                                                                                               |
| `windows/UPSTREAM_PRS.md`         | Every branch: what it does, its tests, review, merge order                                                              |
| `windows/ROADMAP.md`              | The phases and what "done" means for each                                                                               |
| `windows/PROGRESS.md`             | What was done and the evidence, by date                                                                                 |
| `windows/BACKLOG.md`              | Known gaps and why tests still fail                                                                                     |
| `windows/BLOCKERS.md`             | Things only the owner can do                                                                                            |
| `windows/DECISIONS_FOR_REVIEW.md` | Choices made without asking, to confirm or change                                                                       |
| `windows/adr/`                    | The larger technical decisions                                                                                          |
| `windows/DEPENDENCIES.md`         | New dependencies and why                                                                                                |
| `windows/NEXT.md`                 | Next steps, and how to work on this machine                                                                             |
| `windows/scripts/`                | Environment, push and test scripts                                                                                      |

## The branches

By area; the numbers are the rows in UPSTREAM_PRS.md.

- Finding and running programs: 1, 4, 5, 6, 7, 10, 14, 20
- Server and runner lifetime: 2, 3, 8, 9, 17, 18, 21
- Agents and sign-ins: 11, 12, 31, 32, 33, 35
- Packaging, install, start and update: 13, 15, 16, 19, 22
- Files and paths: 23, 24, 25, 26, 36, 37
- Tools: 27 (Git hosts), 28 (browser), 29 (graphics load), 30 (PowerShell)
- Tests only: 34

Number 36 fixes data loss: renaming a file could silently replace another one.

All 37 are on the fork at the same commits as on this PC. Each passed the full
pre-push checks on Linux when it was pushed.

## Only on this PC

These are not on GitHub and would be lost with the disk.

- `fork/integration`: all 37 branches merged together, for testing them as one.
  It is never pushed. It can be made again by merging the branches in the order
  in UPSTREAM_PRS.md, but conflicts have to be resolved again. When resolving
  one, check every branch that touches the file: taking one side whole dropped
  another branch's export once.
- `tmp/windows-after-22/`: the results of the last full test run.
- The WSL distribution `Ubuntu-24.04`, which pushes go through so that the
  full checks run on Linux.

## Where to start again

1. Bring the fork up to date: fetch `upstream/main`, merge it into
   `fork/phase1-notes` and `fork/integration`, and see which branches no
   longer apply cleanly.
2. Run the whole test suite on Windows on `fork/integration`. The last run had
   22 branches and 665 failing cases, down from 1,078. It has not been run
   with all 37. They do build and typecheck together.
3. Sort the failures into product bugs, tests to fix, and tests that can't run
   on Windows. Many are Linux desktops, macOS tools, or shell scripts that
   stand in for programs.
4. Run a first chat, once an agent is signed in (B6 in BLOCKERS.md).
5. Close the known gaps under item 13 of BACKLOG.md. The main ones: moving
   files between drives, OpenCode's Claude provider for a linked account, and
   Linux-only features that should say they are unavailable.
6. Add a Windows CI job in the shape upstream would accept. That finishes
   phase 1. Then start phase 2.

## Needed from the owner

Details and steps are in BLOCKERS.md.

- Sign an agent into a Windows test server (B6).
- Say when terms with 851-labs are agreed (B1). Until then nothing goes there.
- Free disk space before phase 2. The disk was 99% full, with 12 GB left.
- Developer Mode for symlinks (B5), also needed for phase 2.
- Optional: PowerShell 7 (B7) and the Spectre libraries (B3).
- Delete `C:\cv-rt`, a leftover from a packaging test.

## Rules to keep

- Nothing is filed or pushed on 851-labs' repository. Pushing to it is
  disabled in this checkout.
- Each branch covers one thing, is cut from `upstream/main` (or the branch it
  needs), and is reviewed before it is pushed.
- Never edit `apps/macos`, `apps/ios`, `apps/pixelbook` or
  `packages/ghostty-terminal`. macOS and Linux behaviour must not change.
- No skipped tests, no `--no-verify`, no loosened lint rules.
- Before pushing, lint with the full command in `package.json`. Without
  `--type-aware` it misses errors the push checks catch.
- Keep the machine quiet during a push. Running builds next to it once made
  the test runner crash and the push fail.
