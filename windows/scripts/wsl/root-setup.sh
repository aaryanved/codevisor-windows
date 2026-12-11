#!/usr/bin/env bash
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq build-essential python3 unzip ca-certificates curl git >/dev/null
id dev >/dev/null 2>&1 || useradd -m -s /bin/bash dev
printf '[user]\ndefault=dev\n[interop]\nenabled=true\nappendWindowsPath=false\n' > /etc/wsl.conf
echo "root setup done"
