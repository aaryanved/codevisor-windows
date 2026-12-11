#!/usr/bin/env bash
set -euo pipefail
. ~/.profile
[ -d ~/codevisor/.git ] || git clone -q https://github.com/aaryanved/codevisor-windows.git ~/codevisor
cd ~/codevisor
git remote get-url upstream >/dev/null 2>&1 || git remote add upstream https://github.com/851-labs/codevisor.git
git remote set-url --push upstream DISABLED
git remote get-url win >/dev/null 2>&1 || git remote add win /mnt/c/Users/ADMIN/Desktop/codevisor-windows
git remote set-url --push win DISABLED
git config credential.https://github.com.helper '!f() { test "$1" = get || exit 0; echo username=x-access-token; echo "password=$("/mnt/c/Program Files/GitHub CLI/gh.exe" auth token | tr -d "\r")"; }; f'
git fetch -q upstream main
git remote -v
git log --oneline -1
