#!/usr/bin/env bash
set -euo pipefail
cd ~/dl
curl -fsSLO "https://download.swift.org/swiftly/linux/swiftly-$(uname -m).tar.gz"
tar zxf "swiftly-$(uname -m).tar.gz"
./swiftly init --quiet-shell-followup --assume-yes --skip-install >/dev/null 2>&1 || ./swiftly init --quiet-shell-followup --assume-yes --skip-install
. "${SWIFTLY_HOME_DIR:-$HOME/.local/share/swiftly}/env.sh"
swiftly install --use latest 2>&1 | tail -3
swift --version
toolchain_lib="$(swiftly use --print-location)/usr/lib"
[ -n "$(tail -c1 ~/.profile)" ] && echo >> ~/.profile
grep -q LINUX_SOURCEKIT_LIB_PATH ~/.profile || echo "export LINUX_SOURCEKIT_LIB_PATH=\"$toolchain_lib\"" >> ~/.profile
sed -i "s|^\. '\(.*swiftly/env.sh\)'$|[ -n \"\${BASH_VERSION:-}\" ] \&\& . '\1'|" ~/.profile
