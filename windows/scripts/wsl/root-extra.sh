#!/usr/bin/env bash
set -euo pipefail
DEBIAN_FRONTEND=noninteractive apt-get install -y -qq zip python3-pip >/dev/null
zip -v | head -2 | tail -1
grep -q '^tmpfs /tmp ' /etc/fstab || echo 'tmpfs /tmp tmpfs mode=1777,size=3G 0 0' >> /etc/fstab
mountpoint -q /tmp || mount /tmp
findmnt -no FSTYPE,SIZE /tmp
