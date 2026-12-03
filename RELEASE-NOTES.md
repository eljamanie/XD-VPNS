XD.VPNS v0.1.1 memperbaiki alur installer awal:

- Menanyakan port opsional (Enter = 1991) untuk instalasi baru; PORT dapat diberikan untuk instalasi noninteraktif.
- Memvalidasi port dan mendeteksi listener lain pada port pilihan.
- Menampilkan URL HTTP IP:PORT untuk membuka panel awal; domain diisi dalam panel untuk instalasi akhir.
- Mempertahankan port, password, status setup, dan data VPN pada pemasangan ulang.
- Memasang dependensi runtime sebelum self-check binary.

Binary panel sama dengan v0.1.0: XD.VPNS, navigasi bawah, kartu compact, identifier baru xd_pay. Setelah setup selesai panel diakses melalui domain HTTPS, port awal hanya listen localhost. Firewall cloud perlu diatur sesuai port pilihan.

Validasi: tes pemilihan port, tiga tes regresi backend/UI, sintaks shell dan checksum paket. Instalasi penuh layanan VPN pada VPS kosong belum diuji.
