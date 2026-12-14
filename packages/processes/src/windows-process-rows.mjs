/** @typedef {import("./index.mjs").ProcessTableEntry} ProcessTableEntry */
/** @typedef {{pid: number, ppid: number, image: string}} SnapshotEntry */

/**
 * @param {SnapshotEntry[]} processes @param {Map<number, string>} startTimes
 * @param {string} takenAt @param {boolean} includeCommand @returns {ProcessTableEntry[]}
 */
export function windowsProcessTable(processes, startTimes, takenAt, includeCommand) {
  return processes
    .filter((entry) => !startedAfter(startTimes.get(entry.pid) ?? "", takenAt))
    .map((entry) => ({
      pid: entry.pid,
      ppid: parentOf(entry, startTimes),
      pgid: entry.pid,
      startedAt: startTimes.get(entry.pid) ?? "",
      state: runningState,
      command: includeCommand ? entry.image : ""
    }))
}

/** @param {string} time */
export const fileTimeDate = (time) =>
  new Date(Number(BigInt(time) / hundredNanosecondsPerMs - msFrom1601To1970))

const hundredNanosecondsPerMs = 10_000n
const msFrom1601To1970 = 11_644_473_600_000n

const runningState = "R"

/** @param {SnapshotEntry} entry @param {Map<number, string>} startTimes */
const parentOf = (entry, startTimes) => {
  const child = startTimes.get(entry.pid) ?? ""
  const parent = startTimes.get(entry.ppid) ?? ""
  if (parent === "" || child === "" || startedAfter(parent, child)) return 0
  return entry.ppid
}

/** @param {string} time @param {string} reference */
const startedAfter = (time, reference) => time !== "" && BigInt(time) > BigInt(reference)
