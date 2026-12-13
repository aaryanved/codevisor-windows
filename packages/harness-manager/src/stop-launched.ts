import type { ChildProcess } from "node:child_process"

import { stopProcessTree } from "@codevisor/processes"

export const stopLaunched = (child: ChildProcess): void => {
  if (process.platform !== "win32" || child.pid === undefined || child.exitCode !== null) {
    child.kill()
    return
  }
  void stopProcessTree(child.pid).catch(() => child.kill())
}
