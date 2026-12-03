#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
command -v node >/dev/null
command -v npm >/dev/null
node --check custom/backend.cjs
node --check custom/app.js
node --experimental-sea-config sea-config.json
cp "$(command -v node)" xd-vpns
node node_modules/postject/dist/cli.js xd-vpns NODE_SEA_BLOB xd-vpns.blob --sentinel-fuse NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2
chmod 755 xd-vpns
./xd-vpns --check
sha256sum xd-vpns > xd-vpns.sha256
