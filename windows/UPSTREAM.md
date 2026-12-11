# Upstream base

- Upstream: https://github.com/851-labs/codevisor (AGPL-3.0)
- Fork: https://github.com/aaryanved/codevisor-windows
- Assessment commit in the brief: `32d5e76` (2026-12-07)
- Actual starting commit: `ca2918173bf2c15f7c510dea0ef88f37a0cd6945`
  (2026-12-09, "Show the agent's harness icon as its avatar in a bot thread
  (#1613)"). The fork's `main` and `upstream/main` were identical at the start.

## Remotes

```
origin    https://github.com/aaryanved/codevisor-windows.git (fetch, push)
upstream  https://github.com/851-labs/codevisor.git (fetch)
upstream  DISABLED (push)
```

`gh repo set-default aaryanved/codevisor-windows` is set. Every `gh pr` and
`gh issue` call passes `--repo aaryanved/codevisor-windows`.

## Contact status with 851-labs

`not yet contacted` (the brief's placeholder was not filled in, so the most
restrictive value applies). Nothing is filed on `851-labs/codevisor`.

## Syncing

Upstream-bound branches are cut from `upstream/main` and rebased onto it
before review. Fork `main` merges `upstream/main` (never force-pushed).
