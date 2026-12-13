import type { HarnessDefinition } from "./harness-definition-types.js"

export const installHintOn = (
  platform: NodeJS.Platform,
  { installHint, installMethods = [], windowsInstallHint }: HarnessDefinition
): string | undefined => {
  if (platform !== "win32" || !installHint?.startsWith("curl ")) return installHint
  if (windowsInstallHint !== undefined) return windowsInstallHint
  const npm = installMethods.find((method) => method.kind === "npm")
  return npm?.packageName === undefined ? undefined : `npm install -g ${npm.packageName}`
}
