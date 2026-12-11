#!/usr/bin/env bash
git config --global --get-all safe.directory | grep -qx /mnt/c/Users/ADMIN/Desktop/codevisor-windows/.git || git config --global --add safe.directory /mnt/c/Users/ADMIN/Desktop/codevisor-windows/.git
git config --global --get-all safe.directory | grep -qx /mnt/c/Users/ADMIN/Desktop/codevisor-windows || git config --global --add safe.directory /mnt/c/Users/ADMIN/Desktop/codevisor-windows
git config --global --get-all safe.directory
