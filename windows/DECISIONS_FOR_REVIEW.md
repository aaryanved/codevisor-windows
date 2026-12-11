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
