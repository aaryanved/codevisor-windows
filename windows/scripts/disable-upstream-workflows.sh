#!/usr/bin/env bash
set -euo pipefail

repo="aaryanved/codevisor-windows"
keep=".github/workflows/windows-fork-ci.yml"

gh api "repos/$repo/actions/workflows" --paginate --jq '.workflows[] | "\(.id)\t\(.state)\t\(.path)"' |
  while IFS=$'\t' read -r id state path; do
    if [[ "$path" == "$keep" ]]; then
      echo "keep     $path ($state)"
      continue
    fi
    if [[ "$state" == "active" ]]; then
      gh api -X PUT "repos/$repo/actions/workflows/$id/disable" >/dev/null
      echo "disabled $path"
    else
      echo "already  $path ($state)"
    fi
  done
