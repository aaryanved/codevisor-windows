import { describe, expect, it } from "vitest"

import { fileTimeDate, windowsProcessTable } from "./windows-process-rows.mjs"

const snapshot = [
  { pid: 10, ppid: 4, image: "pwsh.exe" },
  { pid: 11, ppid: 10, image: "node.exe" },
  { pid: 12, ppid: 10, image: "conhost.exe" },
  { pid: 13, ppid: 10, image: "MsMpEng.exe" },
  { pid: 14, ppid: 99, image: "git.exe" }
]

const startTimes = new Map([
  [10, "134414519550000000"],
  [11, "134414519560000000"],
  [12, "134414519540000000"],
  [13, ""],
  [14, "134414519570000000"]
])

const takenAt = "134414519600000000"

describe("the Windows process table", () => {
  it("turns a Windows file time into a date", () => {
    expect(fileTimeDate("132539328000000000")).toEqual(new Date("2021-01-01T00:00:00Z"))
  })

  it("keeps a parent link only when both start times are known and the parent started first", () => {
    const table = windowsProcessTable(snapshot, startTimes, takenAt, true)

    expect(table.map(({ pid, ppid }) => [pid, ppid])).toEqual([
      [10, 0],
      [11, 10],
      [12, 0],
      [13, 0],
      [14, 0]
    ])
  })

  it("drops a process that started after the snapshot, because its PID was reused", () => {
    const reused = new Map([...startTimes, [11, "134414519610000000"]])

    const table = windowsProcessTable(snapshot, reused, takenAt, true)

    expect(table.map(({ pid }) => pid)).toEqual([10, 12, 13, 14])
  })

  it("gives each process its own group, its start time as identity and no command when asked", () => {
    const [, node] = windowsProcessTable(snapshot, startTimes, takenAt, false)

    expect(node).toEqual({
      pid: 11,
      ppid: 10,
      pgid: 11,
      startedAt: "134414519560000000",
      state: "R",
      command: ""
    })
  })
})
