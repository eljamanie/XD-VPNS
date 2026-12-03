#!/bin/bash
# Shared by the installer and its port selection checks.
validate_panel_port() {
 local candidate=$1
 [[ $candidate =~ ^[0-9]{1,5}$ ]] || return 1
 candidate=$((10#$candidate))
 (( candidate >= 1 && candidate <= 65535 )) || return 1
 case "$candidate" in
  22|53|80|443|8080|8443|8880|10000|10001|10002|10003|10004|10005|10006|10085|18081) return 1;;
 esac
}
choose_panel_port() {
 local candidate=${PORT:-} default_port=1991
 if [[ -n $candidate ]]; then
  validate_panel_port "$candidate" || { echo 'PORT tidak valid atau dicadangkan untuk layanan lain.' >&2; return 1; }
 else
  if [[ ! -t 0 ]]; then
   candidate=$default_port
   echo "Input noninteraktif: memakai port $default_port. Atur PORT untuk menggantinya." >&2
  else
   while true; do
    read -r -p "Port panel awal (opsional, Enter = $default_port): " candidate || return 1
    candidate=${candidate:-$default_port}
    if validate_panel_port "$candidate"; then break; fi
    echo 'Port tidak valid atau dicadangkan. Pilih port lain.' >&2
   done
  fi
 fi
 PANEL_PORT=$((10#$candidate))
}
