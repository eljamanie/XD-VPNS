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
source ./installer-port.sh
if [[ -s /opt/xd-vpns/.env ]]; then
 PANEL_PORT=$(sed -n 's/^PORT=//p' /opt/xd-vpns/.env | head -1)
 validate_panel_port "$PANEL_PORT" || { echo 'PORT konfigurasi lama tidak valid; periksa /opt/xd-vpns/.env'; exit 1; }
 echo "Konfigurasi sudah ada: mempertahankan port $PANEL_PORT dan password lama."
else
 echo 'Pilih port yang sudah Anda izinkan pada firewall VPS.'
 choose_panel_port
 if command -v ss >/dev/null && [[ -n $(ss -H -ltn "sport = :$PANEL_PORT") ]]; then
  echo "Port $PANEL_PORT sedang dipakai. Jalankan lagi dengan port lain."
  exit 1
 fi
fi
apt-get update
apt-get install -y libatomic1 curl openssl ca-certificates
./xd-vpns --check
install -d -m 700 /opt/xd-vpns
if [[ ! -s /opt/xd-vpns/.env ]]; then
 PASSWORD=$(openssl rand -hex 24)
 SALT=$(openssl rand -hex 32)
 printf 'PORT=%s\nAPI_PASSWORD=%s\nKEY_SALT=%s\n' "$PANEL_PORT" "$PASSWORD" "$SALT" > /opt/xd-vpns/.env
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
printf '\nXD.VPNS aktif. Port konfigurasi: %s\n' "$PANEL_PORT"
if [[ -f /etc/noobzvpns/panel-access.json ]] && grep -Eq '"setupComplete"[[:space:]]*:[[:space:]]*true' /etc/noobzvpns/panel-access.json; then
 echo 'Setup sebelumnya sudah selesai: buka domain panel yang sudah dikonfigurasi, tanpa port awal.'
 echo 'Pemasangan ulang tidak menghapus status setup, domain, atau data VPN.'
else
 PUBLIC_IP=$(curl -4 -fsS --connect-timeout 3 --max-time 5 https://api.ipify.org || true)
 [[ $PUBLIC_IP =~ ^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$ ]] || PUBLIC_IP=IP-VPS
 printf 'Buka http://%s:%s/panel (HTTP, sebelum setup domain).\n' "$PUBLIC_IP" "$PANEL_PORT"
 echo 'Masuk ke panel, lalu isi domain dan jalankan instalasi akhir di sana.'
 echo 'Izinkan port tersebut pada firewall VPS/cloud. Installer tidak mengatur firewall cloud.'
fi
echo 'Lihat password panel: cat /opt/xd-vpns/.env'

