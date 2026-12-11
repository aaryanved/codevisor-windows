#!/usr/bin/env bash
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive
apt-get install -y -qq jq gnupg2 libcurl4-openssl-dev libxml2-dev libncurses-dev libedit2 libgcc-13-dev libpython3-dev libsqlite3-0 libstdc++-13-dev libz3-dev pkg-config tzdata zlib1g-dev binutils git unzip >/dev/null
jq --version
