#!/bin/bash
# Offline installer: keep this script beside the built xd-vpns binary and checksum.
set -euo pipefail
umask 077
cd "$(dirname "$0")"
[[ $EUID == 0 ]] || { echo 'Jalankan sebagai root'; exit 1; }
[[ $(uname -m) == x86_64 ]] || { echo 'Paket ini untuk Linux x86_64'; exit 1; }
command -v systemctl >/dev/null
# Never run two managers against the same live backend databases.
if systemctl is-active --quiet noobzvpns-api; then
 echo 'Panel lama masih aktif. Paket sudah siap; hentikan panel lama saat migrasi terjadwal sebelum memasang XD.VPNS.'
 exit 1
fi
sha256sum -c xd-vpns.sha256
./xd-vpns --check
PORT=${PORT:-1992}
case "$PORT" in ''|*[!0-9]*) echo 'Port tidak valid'; exit 1;; esac
(( PORT >= 1 && PORT <= 65535 )) || exit 1
case "$PORT" in 22|53|80|443|8080|8443|8880|10000|10001|10002|10003|10004|10005|10006|10085|18081) echo 'Port dicadangkan'; exit 1;; esac
apt-get update
apt-get install -y libatomic1 curl openssl ca-certificates
install -d -m 700 /opt/xd-vpns
if [[ ! -s /opt/xd-vpns/.env ]]; then
 PASSWORD=$(openssl rand -hex 24)
 SALT=$(openssl rand -hex 32)
 printf 'PORT=%s\nAPI_PASSWORD=%s\nKEY_SALT=%s\n' "$PORT" "$PASSWORD" "$SALT" > /opt/xd-vpns/.env
 chmod 600 /opt/xd-vpns/.env
fi
install -m 755 xd-vpns /opt/xd-vpns/xd-vpns.new
if [[ -f /opt/xd-vpns/xd-vpns ]]; then cp -p /opt/xd-vpns/xd-vpns /opt/xd-vpns/xd-vpns.bak; fi
mv /opt/xd-vpns/xd-vpns.new /opt/xd-vpns/xd-vpns
cat > /etc/systemd/system/xd-vpns.service <<'UNIT'
[Unit]
Description=XD.VPNS Panel
After=network-online.target
Wants=network-online.target
[Service]
Type=simple
User=root
WorkingDirectory=/opt/xd-vpns
ExecStart=/opt/xd-vpns/xd-vpns
Restart=on-failure
RestartSec=5
LimitNOFILE=65535
[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable --now xd-vpns
systemctl restart xd-vpns
sleep 3
systemctl is-active --quiet xd-vpns
printf 'XD.VPNS aktif. Konfigurasi port/password: /opt/xd-vpns/.env\nBuka http://IP-VPS:PORT/panel untuk setup pertama.\n'
