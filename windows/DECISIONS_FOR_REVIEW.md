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

## D5. koffi for Windows process calls

`packages/processes` needs native Win32 calls on Windows (ADR-006). I chose
the koffi FFI library over a Rust napi crate so the Windows server does not
depend on upstream's Rust build pipeline. If 851-labs prefers Rust, the same
declarations move into a small crate without changing the JavaScript seam.

## D6. USERNAME is not taken from the machine registry

The machine `Environment` key holds `USERNAME=SYSTEM`. Windows sets USERNAME
per logon, so the agent environment keeps the server's value instead of
layering the registry one over it.

## D7. Reading the registry environment through PowerShell

On Windows, agents' environment is read from the registry with one
`powershell.exe` call that prints UTF-8 JSON. `reg.exe` was faster but prints
in the OEM code page, which garbles non-ASCII paths. The read takes about
0.5–1.2 s and is cached, like the login-shell read on macOS and Linux.

## D8. The app doesn't run PowerShell installers

Some agents publish a Windows installer as `irm <url> | iex`. Running that
from the server as a `powershell.exe -ExecutionPolicy Bypass -Command` line
is blocked by Microsoft Defender, which reports it as
`Trojan:Win32/Commando.C!ml`. That was seen in a test against a local web
server whose script only printed a word. The wording was not changed to get
past Defender.

On Windows the app installs through npm and uv only. For agents with no such
package (Cursor, Antigravity, Muse Code), the install hint shows the vendor's
own command for the person to run. Installing those from the app would need a
signed installer or package from the vendor, such as winget.
