#!/usr/bin/env bash
set -uo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../.."
out="tmp/windows-baseline"
rm -rf "$out"
mkdir -p "$out"
export GITHUB_ACTIONS=true
export TURBO_TELEMETRY_DISABLED=1

step() {
  local name="$1"
  shift
  local started=$SECONDS
  "$@" > "$out/$name.log" 2>&1
  local status=$?
  echo "$name=$status $((SECONDS - started))s" | tee -a "$out/outcomes.txt"
}

step format bun run format:check
step lint bun run lint
step comments bun run comments:check
step ratchet bun run ratchet:check
step boundaries bun run boundaries
step typecheck bun x turbo run typecheck --continue
step typecheck_configs bun run typecheck:configs
step test bun x turbo run test --concurrency=4 --continue --env-mode=loose
step dev_scripts bun run dev:scripts:test
step release_scripts bun run release:scripts:test

node windows/scripts/junit-failures.mjs "$out/vitest-failures.tsv" | tee "$out/vitest-failures-by-package.txt"
