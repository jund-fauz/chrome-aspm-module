# Kompatibilitas versi dengan app ASPM

Catatan lengkap + checklist ada di repo app: `main-aspm/notes/compatibility.md`. Ringkasnya:

- **Dua versi**: private = `version` di `manifest.json`, naik di setiap perubahan (dipakai saat
  *Load unpacked*); publik = `PUBLIC_VERSION`, versi untuk upload Chrome Web Store berikutnya, jadi
  tidak lompat. `package.ps1` membuat `dist/aspm-bridge-<publik>-webstore.zip`: manifest berisi
  versi publik, dan konstanta `BUILD` di `background.js` diisi kedua versi.
  `PUBLIC_VERSION` masih kosong karena versi yang di-submit ke Web Store belum diketahui.
  Isi dari Developer Dashboard sebelum upload berikutnya, lalu isi juga
  `MIN_EXTENSION_PUBLIC_VERSION` di `main-aspm/src/compat.rs`.
- Ekstensi mengirim `hello` dengan `version` (private) dan `publicVersion` (null kecuali build Web
  Store). App (2.8.0+) membalas `welcome` dengan `appVersion`, `appPublicVersion`,
  `minExtensionVersion` dan `minExtensionPublicVersion`. App lama tidak membalas.
- Perbandingan selalu memakai versi private. Pesan menyebut versi publik untuk sisi yang berasal
  dari store (atau app yang terlalu tua untuk menyebut versinya).
- `MIN_APP` di `background.js`: app tertua yang didukung ekstensi ini (private + rilis Microsoft
  Store pertama yang memuatnya).
- App terlalu tua atau ekstensi lebih tua dari `minExtensionVersion` → badge `!` oranye dan
  kotak peringatan di popup.
- **Setiap fitur baru yang butuh app baru** (pesan baru dari/ke app): naikkan `MIN_APP`
  (dengan pasangan publiknya). Kalau app mulai mengirim pesan baru ke ekstensi, app menaikkan
  `MIN_EXTENSION_VERSION`.
- Bump versi di `manifest.json`, dan perbarui tabel riwayat di catatan app. Setelah upload ke Web
  Store, catat di tabel "Rilis publik" di catatan app dan naikkan `PUBLIC_VERSION`.
