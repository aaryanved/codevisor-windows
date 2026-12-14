# ADR-007: One hidden console for the server and its runner

- Status: accepted
- Date: 2026-12-13

## Context

The server runs in the background without a console, and so does the runner it
starts. Windows gives a console program its own window when the program that
starts it has no console. One server start opened 13 terminal windows on
screen: agent version checks, PowerShell reading the environment, and so on.

## Decision

The server and the runner each join a hidden console as they start. They start
`cmd.exe` with a hidden console, attach to it through koffi, and end
`cmd.exe`. The console stays for as long as a program is attached.

## Alternatives

- Setting `windowsHide` wherever a program is started. There are dozens of
  places, some inside agent SDKs, and programs that agents start would still
  open windows.
- Starting the server without `detached`. Node ends such a child together with
  the process that started it.
- `AllocConsole` and hiding its window. The window can show for a moment first.

## Consequences

- No window opened during a full start, agent checks and update checks.
- It adds about 60 ms to startup.
- A server run from a terminal keeps that terminal's console.
- Attaching drops the control handler Node registered when it started, so
  Ctrl+Break from any program in the console ended the server. The server
  registers a handler again after it joins.
- Programs in the console still share it. One that sends Ctrl+Break to
  everything in its console reaches the other agents too.
- If `cmd.exe` can't be started, the server logs it and runs without a
  console, as before.
