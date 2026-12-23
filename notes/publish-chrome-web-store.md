# Publish ke Chrome Web Store

Item: ASPM Bridge for Apps Script, ID `dhpaikjlkekfoihfknfommfkcgeoajlp`.
Dashboard: https://chrome.google.com/webstore/devconsole

## Pakai MCP windows-use, bukan claude-in-chrome

Dashboard ini tidak bisa dikerjakan lewat ekstensi Claude in Chrome. Pada 2026-12-20, tab yang dibuka
ekstensi mentok di halaman verifikasi login Google, padahal di tab Chrome biasa dashboard sudah login.
Pakai MCP windows-use (`windows-mcp`), yang mengendalikan layar dan mouse langsung.

- Server ini terdaftar per folder di Claude Code. Kalau tool-nya tidak muncul di sesi, daftarkan untuk
  folder itu lalu buka ulang sesinya.
- Buka dashboard di tab Chrome biasa. Kalau diminta password Google, pengguna yang mengisi.
- Ambil screenshot setelah tiap langkah, dan tutup tab-nya setelah selesai.

## Dari `uli`, lewat laptop

Sesi SSH tidak punya akses ke layar. Yang berhasil (2026-12-23): salin zip ke laptop dengan `scp`, lalu jalankan
`claude -p` lewat scheduled task `LogonType Interactive` dengan `--strict-mcp-config --mcp-config` (hanya
`windows-mcp`) dan `--allowedTools "mcp__windows-mcp__*"`. Laptop harus menyala dan tidak terkunci. Jangan menulis
`--tools ""` di PowerShell 5.1: argumen kosong dibuang, dan opsi berikutnya ikut tertelan.

## Langkah

1. Cek versi yang sedang tayang di dashboard (halaman **Paket**, kolom *Diterbitkan*).
2. Pastikan `PUBLIC_VERSION` naik satu langkah SemVer dari versi itu: fitur baru = minor, hanya
   perbaikan = patch. Jangan memakai versi private dan jangan melompat.
3. Buat zip: `powershell -NoProfile -ExecutionPolicy Bypass -File package.ps1`.
4. **Paket** > **Upload paket baru** > **Pilih file**, lalu ketik path lengkap zip-nya.
5. Buka lagi **Paket**. Kolom *Draf* harus berisi versi baru, dan izinnya tidak berubah tanpa sengaja.
6. **Listingan Play Store** > **Kirim untuk ditinjau**. Biarkan opsi publikasi otomatis tercentang.
7. Status harus jadi "Menunggu peninjauan". Catat di tabel "Rilis publik" di
   `main-aspm/notes/compatibility.md`, lalu naikkan `PUBLIC_VERSION` untuk rilis berikutnya.

## Riwayat

Versi di tabel ini sudah rilis: jangan di-build ulang atau ditimpa. `PUBLIC_VERSION` harus lebih tinggi
dari versi yang tayang sebelum menjalankan `package.ps1`.

| Publik | Private | Tanggal submit | Status |
|---|---|---|---|
| 1.1.3 | 1.1.3 | - | Digantikan 1.2.0 |
| 1.2.0 | 1.3.0 (`9c4d15d`) | 2026-12-20 | **Tayang** (dicek 2026-12-23) |
| 1.3.0 | 1.6.0 (`d0c53ea`) | 2026-12-23 | Menunggu peninjauan |
