#!/usr/bin/env bash
set -euo pipefail
. ~/.profile
export TURBO_CONCURRENCY=2 CARGO_BUILD_JOBS=4
taskset -cp 0-5 $$ >/dev/null
branch="$1"
cd ~/codevisor
git fetch -q origin
git switch -q --detach
git fetch -q win "+refs/heads/$branch:refs/heads/$branch" \
  "+refs/remotes/upstream/main:refs/remotes/win/upstream-main"
git merge-base --is-ancestor origin/main "$branch" || {
  echo "$branch does not contain origin/main; rebase or merge it first"
  exit 1
}
bad=$(git log origin/main.."$branch" --not win/upstream-main --format='%an <%ae>%n%B' | grep -inE 'co-authored-by|generated with|claude|anthropic|noreply@anthropic' || true)
if [ -n "$bad" ]; then
  echo "attribution check FAILED:"
  echo "$bad"
  exit 1
fi
echo "attribution check: clean"
git push origin "$branch:main" 2>&1 | sed 's/\x1b\[[0-9;]*m//g' | grep -vE '^\s*$|─|│|╭|╰' | tail -12
echo "push exit ${PIPESTATUS[0]}"
