# ADR-006: Native process API on Windows through koffi

- Status: accepted (open to revision by upstream, see DECISIONS_FOR_REVIEW D5)
- Date: 2026-12-11

## Context

`packages/processes` builds process identities, trees and the owned-process
tracker on `ps -axo` (and `lsof`/`/proc` for working directories). Windows
has no `ps`; under Git Bash, MSYS `ps` rejects the options. The tracker polls
the table every 250 ms per tracked tree, so the source must be fast.

Measured on this machine (335 processes):

| Source                                  | Time                                    |
| --------------------------------------- | --------------------------------------- |
| `powershell` + `Get-CimInstance` (cold) | 2845 ms                                 |
| `Get-CimInstance` inside PowerShell     | 576 ms                                  |
| `tasklist` (no parent PIDs)             | 1164 ms                                 |
| Toolhelp snapshot + `GetProcessTimes`   | 56 ms (first call, including FFI setup) |

Only a native call is fast enough. The later seams need native calls too: Job
Objects to stop a tree that has lost its root, the working directory of a
process (PEB read), and console control events for graceful stops.

## Options

1. A Rust napi crate in the existing `packages/net` Cargo workspace. Matches
   upstream's Rust stack, but `@codevisor/net` is loaded lazily and only for
   the cloud tunnel; this would make upstream's Rust build pipeline a hard
   requirement of every Windows server build, and adds win32 targets,
   artifact caching and CI before the first process call works.
2. koffi (MIT, prebuilt binaries for win32 x64/arm64 as optional per-platform
   packages, no compile step): Win32 calls declared in JavaScript inside
   `packages/processes`, imported only on win32.
3. `@vscode/windows-process-tree` (MIT): node-gyp build, gives pid/ppid/name
   but no creation time, so no PID-reuse protection, and no Job Objects.

## Decision

Option 2. The Windows module (`windows-process-table.mjs`) is imported
dynamically only on win32, so macOS and Linux never load koffi. Pure logic
(turning a snapshot into table rows) lives in a separate module with no FFI,
tested on every platform.

## Consequences

- Windows builds need no Rust or C++ toolchain for process management.
- The Windows server archive must ship `koffi` and its
  `@koromix/koffi-win32-<arch>` package.
- If upstream prefers Rust, the FFI declarations map one to one onto a small
  napi crate; the JavaScript seam stays the same.
