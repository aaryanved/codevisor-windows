#!/usr/bin/env bash
set -euo pipefail
. ~/.profile
export TURBO_CONCURRENCY=2 CARGO_BUILD_JOBS=4
taskset -cp 0-5 $$ >/dev/null
branch="$1"
replaces="${2:-}"
lease=()
if [ -n "$replaces" ]; then
  case "$branch" in windows/*) ;; *) echo "only windows/* branches can be replaced"; exit 1 ;; esac
  lease=("--force-with-lease=$branch:$replaces")
fi
cd ~/codevisor
git fetch -q origin
git switch -q --detach
git fetch -q win "+refs/heads/$branch:refs/heads/$branch" \
  "+refs/remotes/upstream/main:refs/remotes/win/upstream-main"
git switch -q "$branch"
bad=$(git log origin/main..HEAD --not win/upstream-main --format='%an <%ae>%n%B' | grep -inE 'co-authored-by|generated with|claude|anthropic|noreply@anthropic' || true)
if [ -n "$bad" ]; then
  echo "attribution check FAILED:"
  echo "$bad"
  exit 1
fi
echo "attribution check: clean"
git push "${lease[@]}" -u origin "$branch" 2>&1 | sed 's/\x1b\[[0-9;]*m//g' | grep -vE '^\s*$|─|│|╭|╰' | tail -25
echo "push exit ${PIPESTATUS[0]}"
