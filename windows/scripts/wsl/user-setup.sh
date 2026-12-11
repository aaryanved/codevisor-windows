#!/usr/bin/env bash
set -euo pipefail
mkdir -p ~/.local/opt ~/dl && cd ~/dl
v=v24.21.0
curl -fsSLO "https://nodejs.org/dist/$v/node-$v-linux-x64.tar.xz"
curl -fsSLO "https://nodejs.org/dist/$v/SHASUMS256.txt"
grep " node-$v-linux-x64.tar.xz\$" SHASUMS256.txt | sha256sum -c -
tar -xJf "node-$v-linux-x64.tar.xz" -C ~/.local/opt
curl -fsSLo bun.zip https://github.com/oven-sh/bun/releases/download/bun-v1.4.2/bun-linux-x64.zip
curl -fsSLo bun-sums.txt https://github.com/oven-sh/bun/releases/download/bun-v1.4.2/SHASUMS256.txt
echo "$(grep ' bun-linux-x64.zip$' bun-sums.txt | cut -d' ' -f1)  bun.zip" | sha256sum -c -
rm -rf ~/.local/opt/bun-linux-x64 && unzip -q bun.zip -d ~/.local/opt
grep -q codevisor-tools ~/.profile || cat >> ~/.profile <<'P'
# codevisor-tools
export PATH="$HOME/.local/opt/node-v24.21.0-linux-x64/bin:$HOME/.local/opt/bun-linux-x64:$PATH"
P
. ~/.profile
node --version; bun --version
