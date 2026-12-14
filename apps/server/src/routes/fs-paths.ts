import { dirname, isAbsolute, join, parse, relative, resolve } from "node:path"

import { FileError, type FileErrorCode, type FileService } from "@codevisor/files"

import { HttpFailure } from "../server-context.js"

export const expandMachineHome = async (
  files: Pick<FileService, "homeDirectory">,
  requested: string
): Promise<string> => {
  if (requested === "~") return files.homeDirectory()
  if (requested.startsWith("~/")) return join(await files.homeDirectory(), requested.slice(2))
  return requested
}

export const expandFsPath = async (
  files: Pick<FileService, "homeDirectory">,
  requested: string
): Promise<string> => {
  const expanded = await expandMachineHome(files, requested)
  if (!isAbsolute(expanded) || isDevicePath(expanded)) {
    throw new HttpFailure(400, `Path must be absolute: ${requested}`, "invalid_path")
  }
  return resolve(expanded)
}

const isDevicePath = (path: string): boolean => /^\\\\[?.]\\/.test(resolve(path))

export const isRootFolder = (path: string): boolean => dirname(path) === path

export const isRootOrHomeFolder = (path: string, home: string): boolean =>
  isRootFolder(path) || relative(home, path) === ""

export const isOnAnotherMachine = (path: string): boolean =>
  parse(resolve(path)).root.startsWith("\\\\")

const fileErrorStatus: Readonly<Record<FileErrorCode, number>> = {
  binary_file: 415,
  file_conflict: 409,
  file_too_large: 413,
  name_taken: 409,
  not_a_file: 400,
  permission_denied: 403
}

export const fileFailure = (cause: unknown): unknown =>
  cause instanceof FileError
    ? new HttpFailure(fileErrorStatus[cause.code], cause.message, cause.code)
    : cause
