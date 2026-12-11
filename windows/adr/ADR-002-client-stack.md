# ADR-002: Windows client stack (provisional)

- Status: provisional; Phase 2 decides (`ADR-002-result.md`)
- Date: 2026-12-11

## Context

The Mac and iOS apps share Swift packages (`CodevisorProtocol`, `ACPKit`,
`MarkdownCore`, `TranscriptKit`, `CodevisorClient`, `CodevisorCore`). Most files
in them import only Foundation. Codevisor's product principle is native UI
with no webviews.

## Decision

Swift on Windows, reusing the shared Swift packages, with a WinUI 3 UI through
swift-winrt and swift-winui.

Fallback on a no-go: WinUI 3 with C#, with the client generated from
`/v1/openapi.json`.

Out: Tauri, Electron or any other webview UI.

## Go criteria (all required)

- The packages build on Windows and their tests pass.
- A one-hour event-socket run with forced reconnects loses and duplicates no
  events.
- A WinUI 3 window lists live sessions and streams one transcript.
- The conditional sites stay small and Apple behaviour is unchanged.
