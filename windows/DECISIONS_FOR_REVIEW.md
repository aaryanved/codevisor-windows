# Decisions for review

Each entry was decided and acted on; review when convenient.

## D1. Fork name and owner

The brief assumed `<GITHUB_OWNER>/codevisor`. The existing fork is
`aaryanved/codevisor-windows` (a GitHub fork of `851-labs/codevisor`), so all
commands use that. Renaming the fork would not change anything upstream sees.

## D2. Local toolchain without admin

Node 24.21.0 and Bun 1.4.2 (the pinned versions) were installed as portable
archives under `%LOCALAPPDATA%\Programs`, verified against their published
SHA-256 sums and prepended to the user PATH. Python 3.13 was installed
per-user with winget for node-gyp. No machine-wide changes were made.

## D3. Push through a WSL2 clone

Upstream's pre-push hook always runs `dev:scripts:test`, and 33 of its 148
tests fail on native Windows (they assume POSIX). Rather than skip the hook,
branches are pushed from an Ubuntu 24.04 WSL2 clone where the hook runs as it
does on upstream's Linux CI (`windows/scripts/wsl/push.sh`). When the Windows
seams make those tests pass, pushes can move back to native Windows.

## D4. Repo-local Git settings for Windows

`core.autocrlf=false` and `core.eol=lf` are set in this clone's
`.git/config` (not identity settings), because Git for Windows defaults to
CRLF and upstream has no `.gitattributes`. A `.gitattributes` is a candidate
upstream branch.
