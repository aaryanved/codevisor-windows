# ADR-004: Terminal on Windows

- Status: accepted
- Date: 2026-12-11

## Decision

The server owns the pseudoconsole through ConPTY via `node-pty`, exactly as it
owns PTYs on macOS and Linux. The Windows client renders the VT stream with
libghostty-vt, drawn with Direct2D and DirectWrite.

## Consequences

- The terminal socket protocol (`/v1/terminals/:id/socket`: sequence numbers,
  replay, resize) is unchanged.
- `node-pty` builds from source on Windows (winpty and conpty projects). Its
  `binding.gyp` asks for Spectre-mitigated MSVC libraries; CI images have
  them, developer machines need the Visual Studio component.
- Shell integration needs PowerShell scripts next to the bash and zsh ones
  (OSC 7, OSC 133, titles).
