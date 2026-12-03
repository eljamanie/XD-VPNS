#!/bin/bash
set -euo pipefail
[[ $EUID == 0 ]] || { echo 'Jalankan sebagai root'; exit 1; }
command -v curl >/dev/null || { echo 'Pasang curl terlebih dahulu: apt-get update && apt-get install -y curl'; exit 1; }
release='https://github.com/eljamanie/XD-VPNS/releases/download/v0.1.1'
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
cd "$work"
curl -fL --retry 3 "$release/xd-vpns-installer-linux-amd64.tar.gz" -o xd-vpns-installer-linux-amd64.tar.gz
curl -fL --retry 3 "$release/SHA256SUMS" -o SHA256SUMS
sha256sum -c SHA256SUMS
mkdir package
tar -xzf xd-vpns-installer-linux-amd64.tar.gz -C package
cd package
bash install.sh
