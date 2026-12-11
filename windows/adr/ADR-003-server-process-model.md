# ADR-003: Server process model on Windows

- Status: accepted
- Date: 2026-12-11

## Context

On macOS the app bundles Node and starts the server through
SMAppService/launchd (`apps/server/STARTUP.md`). On Linux the installer writes
a systemd user unit. Agents (Claude Code, Codex and others) and terminals must
run as the signed-in user, with that user's PATH, credentials and profile.

## Decision

A per-user server process, supervised by the Windows app when it runs, and
started at logon by a per-user Task Scheduler task. Not a Windows Service.

## Consequences

- No admin rights needed to install or run the server, matching the Linux
  per-user install.
- Agents and PTYs inherit the user's token, so credential stores and per-user
  installs work.
- Services run in session 0 under a service account and cannot host a user's
  interactive tools without impersonation; avoiding them removes that class of
  problems.
- The logon task replaces the systemd unit; the installer mirrors
  `apps/www/public/install.sh`.
