#!/usr/bin/env bash
set -uo pipefail
. ~/.profile
cd ~/codevisor
git switch -q --detach
git fetch -q origin
git checkout -q origin/main
mkdir -p tmp/linux-baseline
GITHUB_ACTIONS=true bun x turbo run test --concurrency=4 --continue --env-mode=loose > tmp/linux-baseline/test.log 2>&1
echo "test=$?" > tmp/linux-baseline/outcomes.txt
bun run release:scripts:test > tmp/linux-baseline/release_scripts.log 2>&1
echo "release_scripts=$?" >> tmp/linux-baseline/outcomes.txt
cat tmp/linux-baseline/outcomes.txt
grep -E 'Tasks:|Failed:' tmp/linux-baseline/test.log
