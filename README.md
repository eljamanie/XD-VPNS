# XD.VPNS

Panel VPN dengan navigasi bawah, kartu compact, dan branding XD.VPNS.

## Instalasi

Untuk Debian/Ubuntu Linux x86_64 dengan systemd, jalankan sebagai root:

```bash
curl -fL https://raw.githubusercontent.com/eljamanie/XD-VPNS/main/bootstrap.sh -o install-xd.sh && bash install-xd.sh
```

Pasang `curl` terlebih dahulu jika belum tersedia: `apt-get update && apt-get install -y curl`.

Installer mengunduh paket dari [GitHub Release v0.1.1](https://github.com/eljamanie/XD-VPNS/releases/tag/v0.1.1), memeriksa checksum, lalu memasang service `xd-vpns`. Jangan menjalankan installer Google Drive panel lama setelahnya karena dapat mengaktifkan panel lama kembali.

Installer menanyakan port awal (Enter = `1991`). Pilih port yang sudah diizinkan pada firewall. Buka `http://IP-VPS:PORT/panel` dengan **HTTP** untuk setup awal. Domain belum diperlukan pada tahap ini. Lihat password dengan `sudo cat /opt/xd-vpns/.env`. Isi domain dan parameter instalasi layanan melalui panel, lalu jalankan instalasi akhir. Setelah setup selesai, akses berpindah ke domain HTTPS; port awal hanya mendengarkan localhost. Untuk instalasi noninteraktif gunakan `PORT=1991 bash install-xd.sh`. Jika panel lama masih aktif, installer berhenti; lakukan backup dan hentikan service lama sebelum migrasi.

## Source dan build

Panel custom dibangun ulang sebagai executable Linux x86_64 dari runtime Node.js bersih dengan bundle backend yang diekstrak dari panel VPS. Backend bukan ditulis ulang: API, login, instalasi, setup, pengelolaan akun, dan routing layanan dipertahankan. Aset HTML/JS ditanam di binary; tidak mengambil tampilan dari panel lama saat berjalan.

Perubahan: branding XD.VPNS; lima navigasi bawah; logout di header; kartu, form, traffic dan tabel compact; default identifier instalasi baru `xd_pay`. Konfigurasi NoobzVPN yang sudah ada dipertahankan.

- `upstream/`: bundle dan aset hasil ekstraksi, disimpan sebagai acuan.
- `custom/`: hasil modifikasi yang dibuild.
- `customize.py`: menghasilkan source custom secara berulang.
- `sea-config.json`: konfigurasi single executable Node.js.
- `build-linux.sh`: build binary; jalankan pada Linux x86_64 dengan Node.js v24.12.0 dan postject 1.0.0-alpha.6 (`npm install --no-audit --no-fund postject@1.0.0-alpha.6`).
- `install.sh`: installer paket offline, tidak mengunduh binary panel lama.

Build: `python3 customize.py`, `node --test tests/setup.cjs`, lalu `bash build-linux.sh`. Node runtime di VPS diperiksa terhadap SHASUMS256.txt resmi.

Hasil build: `xd-vpns` dan `xd-vpns.sha256`. Paket Release memuat binary siap pasang, installer, checksum binary, dan catatan dependensi build.

Paket installer berisi `xd-vpns`, `xd-vpns.sha256`, `installer-port.sh`, dan `install.sh`. Ekstrak lalu jalankan `bash install.sh` sebagai root pada Debian/Ubuntu dengan systemd. Installer berhenti bila panel lama masih aktif untuk menghindari dua pengelola database bersamaan. Binary telah dipasang dan respons panel diperiksa pada VPS yang sudah memiliki layanan; alur bootstrap unduhan baru diverifikasi terpisah.

Lokasi setelah pemasangan: `/opt/xd-vpns/xd-vpns`, `/opt/xd-vpns/.env`, dan `/etc/systemd/system/xd-vpns.service`. Backend kompatibel memakai `/etc/noobzvpns/` dan `/usr/local/etc/xray/` untuk data layanan. Buka `http://IP-VPS:PORT/panel`; password acak tersedia dalam `.env`. Setelah setup, akses panel mengikuti domain/HTTPS yang dikonfigurasi backend.

Batas verifikasi: sintaks backend/frontend, tes identifier baru vs konfigurasi lama, kelengkapan binding antarmuka, dan self-check binary. Belum diuji pemasangan seluruh VPN pada VPS kosong atau rendering visual di browser. Setup masih memakai sumber download mesin VPN dari backend asal; panel custom tidak memakai executable panel lama.

Backend dan aset acuan berasal dari panel upstream; proyek ini memodifikasi tampilannya dan default identifier. Atribusi yang ada dipertahankan.
