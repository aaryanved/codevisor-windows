# ADR-005: Supported Windows platforms

- Status: accepted
- Date: 2026-12-11

## Decision

Windows 11 on x64 and ARM64 are supported. Windows 10 22H2 is best effort.

## Consequences

- Native modules need `win32-x64` and `win32-arm64` builds (`codevisor-net`
  napi targets, `node-pty`, `better-sqlite3`, `sharp`).
- ConPTY is available on both; Windows 10 22H2 has an older ConPTY, so
  terminal fidelity there is best effort.
- CI runs on `windows-latest` (x64). ARM64 is cross-compiled and verified on an
  ARM64 machine when one is available (BLOCKERS.md).
