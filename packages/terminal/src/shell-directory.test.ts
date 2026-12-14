import { expect, it } from "vitest"

import { shellDirectory } from "./shell-directory.js"

it.each([
  ["kitty-shell-cwd://host/Users/me/a b%20c", "/Users/me/a b%20c"],
  ["file://host/Users/me/a%20b", "/Users/me/a b"],
  ["/Users/me/plain", "/Users/me/plain"],
  ["file://host/bad%zz", undefined],
  ["file://host", undefined],
  ["", undefined]
])("reads the folder a shell reported in %j", (reported, folder) => {
  expect(shellDirectory(reported, "linux")).toBe(folder)
})

it.each([
  ["file:///C:/Program%20Files/a", "C:\\Program Files\\a"],
  ["kitty-shell-cwd://host/c:/Users/me", "c:\\Users\\me"],
  ["file:///D:/", "D:\\"],
  ["/home/me", undefined],
  ["file://server/share", undefined]
])("reads the Windows folder a shell reported in %j", (reported, folder) => {
  expect(shellDirectory(reported, "win32")).toBe(folder)
})
