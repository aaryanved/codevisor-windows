import koffi from "koffi"

import { fileTimeDate, windowsProcessTable } from "./windows-process-rows.mjs"

/** @typedef {import("./index.mjs").ProcessTableEntry} ProcessTableEntry */
/** @typedef {import("./windows-process-rows.mjs").SnapshotEntry} SnapshotEntry */
/** @typedef {{dwLowDateTime: number, dwHighDateTime: number}} FileTime */
/** @typedef {{dwSize: number, th32ProcessID: number, th32ParentProcessID: number, szExeFile: string}} ProcessEntryFields */

/* v8 ignore start */
/** @param {boolean} includeCommand @returns {ProcessTableEntry[]} */
export function readWindowsProcessTable(includeCommand) {
  const takenAt = now()
  const processes = snapshotProcesses()
  const startTimes = new Map(processes.map((entry) => [entry.pid, startTime(entry.pid)]))
  return windowsProcessTable(processes, startTimes, takenAt, includeCommand)
}

/** @param {number} pid @returns {Date | undefined} */
export function readWindowsProcessStart(pid) {
  const time = startTime(pid)
  return time === "" ? undefined : fileTimeDate(time)
}

const snapshotProcessesFlag = 0x2
const queryLimitedInformation = 0x1000
const invalidHandle = 0xffffffffffffffffn

const kernel32 = koffi.load("kernel32.dll")

const ProcessEntry = koffi.struct("PROCESSENTRY32W", {
  dwSize: "uint32",
  cntUsage: "uint32",
  th32ProcessID: "uint32",
  th32DefaultHeapID: "uintptr_t",
  th32ModuleID: "uint32",
  cntThreads: "uint32",
  th32ParentProcessID: "uint32",
  pcPriClassBase: "int32",
  dwFlags: "uint32",
  szExeFile: koffi.array("char16_t", 260, "String")
})

koffi.struct("FILETIME", { dwLowDateTime: "uint32", dwHighDateTime: "uint32" })

const createSnapshot = kernel32.func(
  "void * __stdcall CreateToolhelp32Snapshot(uint32 flags, uint32 pid)"
)
const firstProcess = kernel32.func(
  "bool __stdcall Process32FirstW(void *snapshot, _Inout_ PROCESSENTRY32W *entry)"
)
const nextProcess = kernel32.func(
  "bool __stdcall Process32NextW(void *snapshot, _Inout_ PROCESSENTRY32W *entry)"
)
const openProcess = kernel32.func(
  "void * __stdcall OpenProcess(uint32 access, bool inherit, uint32 pid)"
)
const processTimes = kernel32.func(
  "bool __stdcall GetProcessTimes(void *process, _Out_ FILETIME *creation, _Out_ FILETIME *exit, _Out_ FILETIME *kernel, _Out_ FILETIME *user)"
)
const closeHandle = kernel32.func("bool __stdcall CloseHandle(void *handle)")
const systemTime = kernel32.func(
  "void __stdcall GetSystemTimePreciseAsFileTime(_Out_ FILETIME *time)"
)

const now = () => {
  /** @type {FileTime} */
  const time = { dwLowDateTime: 0, dwHighDateTime: 0 }
  systemTime(time)
  return fileTimeText(time)
}

/** @returns {SnapshotEntry[]} */
const snapshotProcesses = () => {
  const snapshot = createSnapshot(snapshotProcessesFlag, 0)
  if (koffi.address(snapshot) === invalidHandle)
    throw new Error("Could not take a snapshot of the process table")

  try {
    return readSnapshot(snapshot)
  } finally {
    closeHandle(snapshot)
  }
}

/** @param {unknown} snapshot @returns {SnapshotEntry[]} */
const readSnapshot = (snapshot) => {
  /** @type {ProcessEntryFields} */
  const entry = {
    dwSize: koffi.sizeof(ProcessEntry),
    th32ProcessID: 0,
    th32ParentProcessID: 0,
    szExeFile: ""
  }
  /** @type {SnapshotEntry[]} */
  const processes = []
  for (let more = firstProcess(snapshot, entry); more; more = nextProcess(snapshot, entry))
    processes.push({
      pid: entry.th32ProcessID,
      ppid: entry.th32ParentProcessID,
      image: entry.szExeFile
    })
  return processes
}

/** @param {number} pid @returns {string} */
const startTime = (pid) => {
  const handle = openProcess(queryLimitedInformation, false, pid)
  if (handle === null) return ""

  try {
    /** @type {FileTime} */
    const created = { dwLowDateTime: 0, dwHighDateTime: 0 }
    if (!processTimes(handle, created, {}, {}, {})) return ""
    return fileTimeText(created)
  } finally {
    closeHandle(handle)
  }
}

/** @param {FileTime} time */
const fileTimeText = (time) =>
  ((BigInt(time.dwHighDateTime) << 32n) | BigInt(time.dwLowDateTime)).toString()
/* v8 ignore stop */
