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

## D9. Server features that need no Windows version

Checked so they don't come up again:

- **Private files.** The data folder is in the user's profile, which Windows
  already limits to the user, Administrators and SYSTEM (checked with
  `icacls`). A data folder moved elsewhere gets that folder's permissions.
- **Credential Manager.** The server uses a keychain only on macOS. Linux keeps
  credentials in files, and Windows does the same.
- **Named pipes.** The Unix sockets that remain belong to macOS-only and
  Linux-only features.
- **Keeping the machine awake.** macOS only; Linux doesn't have it either.
- **Line endings.** A synced workspace follows the user's own Git settings, as
  any clone does.

## D10. Codevisor's own PowerShell script

Ghostty has no shell integration for PowerShell, so terminals use a short
script of ours. It is loaded as text through `-Command`, because the default
execution policy blocks script files, and it does not change that policy. It
runs after the user's profile, so prompts from oh-my-posh and similar are
kept. cmd.exe has no equivalent and stays without folder and command tracking.

## D11. Junctions and copies instead of symlinks

Extra accounts share folders and files with the user's own setup. Symlinks do
that on macOS and Linux, but on Windows they need Developer Mode. Folders use
junctions, as the app already did for Claude, so they stay shared live.

Files (instructions, model lists, settings) are copied. A hidden note beside
each copy holds a hash of what was copied. When the account next starts:

- a copy it hasn't changed follows the user's file, including when the user
  deletes it;
- a copy it has changed is its own from then on and is never overwritten.

Two things differ from macOS and Linux. A change to one of these files reaches
the account at its next start, not at once. A change the agent makes stays with
that account, where a symlink would have written it to the user's file.
Antigravity's `settings.json` is the exception: it is replaced at each start
when the user has one, as the app already does with a regular file there.

Hard links came first and were dropped. A program that replaces a file breaks
its hard link, and after that a review found several ways to lose an edit or
keep old settings without anyone noticing.

Deleting an account's folder with Node removes the junction and never what it
points to (checked with `rm` and `rmSync`).
