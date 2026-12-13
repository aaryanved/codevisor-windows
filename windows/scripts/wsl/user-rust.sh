#!/usr/bin/env bash
set -euo pipefail
command -v rustup >/dev/null || curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y --profile minimal --default-toolchain none >/dev/null 2>&1
. ~/.cargo/env
cd ~/codevisor && rustup show active-toolchain 2>&1 | tail -1 && rustc --version
lock() { node -p "require('./scripts/net-build.lock.json').$1"; }
python3 -m pip install --user --break-system-packages --quiet \
  "ziglang==$(lock zig)" "cargo-zigbuild==$(lock cargoZigbuild)"
rustup target add "$(uname -m | sed 's/arm64/aarch64/')-unknown-linux-gnu"
cargo-zigbuild --version
