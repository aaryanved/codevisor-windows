# ADR-001: Native Windows server first

- Status: accepted
- Date: 2026-12-11

## Context

Codevisor is a server (`apps/server`, Node + TypeScript on Effect) plus native
clients. The Mac and iOS apps already drive remote machines. Linux has a
server-only install.

## Decision

Port the server to Windows before any client work.

## Consequences

- A Windows PC becomes useful as a remote machine for the existing Mac and iOS
  apps as soon as Phase 1 lands, with no new client.
- The seams (processes, signals, shells, paths, file modes, credentials,
  packaging) are all in TypeScript, which upstream can review with its existing
  CI plus one `windows-latest` job.
- The client work in Phases 2 and 3 builds on a server that already runs
  locally on Windows, so the local-server lifecycle in `CodevisorCoreWindows`
  has a real target.
