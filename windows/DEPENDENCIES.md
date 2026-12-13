# New dependencies

Every dependency added for Windows support, with its licence and why it is
AGPL-3.0-compatible.

| Dependency | Version | Used by                           | Licence | Branch                  | Notes                                                                                                                                                  |
| ---------- | ------- | --------------------------------- | ------- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| koffi      | 3.5.0   | `packages/processes` (win32 only) | MIT     | `windows/process-table` | FFI to kernel32 (Toolhelp, process times); prebuilt `@koromix/koffi-<platform>` optional packages, also MIT. MIT is compatible with AGPL-3.0. ADR-006. |
