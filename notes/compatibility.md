# Kompatibilitas versi dengan app ASPM

Catatan lengkap + checklist ada di repo app: `main-aspm/notes/compatibility.md`. Ringkasnya:

- Ekstensi mengirim versinya di `hello`; app (2.8.0+) membalas
  `{"type":"welcome","appVersion","minExtensionVersion"}`. App lama tidak membalas.
- `MIN_APP_VERSION` di `background.js`: app tertua yang didukung ekstensi ini.
- App terlalu tua atau ekstensi lebih tua dari `minExtensionVersion` → badge `!` oranye dan
  kotak peringatan di popup.
- **Setiap fitur baru yang butuh app baru** (pesan baru dari/ke app): naikkan `MIN_APP_VERSION`.
  Kalau app mulai mengirim pesan baru ke ekstensi, app menaikkan `MIN_EXTENSION_VERSION`.
- Bump versi di `manifest.json`, dan perbarui tabel riwayat di catatan app.
