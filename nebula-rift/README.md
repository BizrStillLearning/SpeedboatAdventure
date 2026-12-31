# NEBULA RIFT

Permainan speedboat tempur 3D untuk browser desktop dan Android. Satu inti permainan TypeScript, dua adapter platform. Versi HTML tunggal yang lama ada di riwayat git, commit `273208e`.

## Menjalankan

Butuh Node.js 22 atau lebih baru.

```sh
npm install
npm run dev          # pengembangan
npm run build        # periksa tipe, lalu build ke dist/
npm run preview      # sajikan dist/ di http://localhost:4173
npm test             # tes unit (Vitest)
npm run test:e2e     # tes browser (Playwright, memakai Chrome terpasang, butuh hasil build)
```

Versi desktop adalah isi `dist/`. Unggah ke hosting statis mana pun.

## Android

Butuh Android Studio (JDK 21 atau lebih baru ikut di dalamnya) dan Android SDK 37. Skrip mencari JDK dan SDK sendiri; `JAVA_HOME` dan `ANDROID_HOME` bisa menimpanya.

```sh
npm run android:apk    # build web, sinkronkan, hasilkan APK debug
npm run android:aab    # AAB rilis
npm run android:open   # buka di Android Studio
```

- APK: `android/app/build/outputs/apk/debug/app-debug.apk`
- AAB: `android/app/build/outputs/bundle/release/app-release.aab`. File ini **belum ditandatangani**. Untuk Play Store, buat keystore lalu tanda tangani lewat Android Studio (Build, Generate Signed App Bundle).

Minimum: Android 8.0, OpenGL ES 3.0, dan Android System WebView 111. WebView yang lebih lama menampilkan petunjuk pembaruan.

## Kendali

| | Keyboard | Sentuh |
|---|---|---|
| Belok | Panah kiri dan kanan | Geser jempol kiri |
| Gas dan rem | Panah atas dan bawah | Geser jempol kanan |
| Flare | F | Tombol Flare |
| Jeda | Space | Tombol jeda atau tombol Kembali |
| Mulai ulang | R | Menu jeda |
| Senyap | M | Tombol suara |

## Struktur

| Folder | Isi |
|---|---|
| `src/core` | Konfigurasi, putaran utama, keadaan permainan |
| `src/player`, `src/enemy`, `src/combat` | Aturan permainan. Tidak bergantung pada profil grafis |
| `src/world`, `src/rendering`, `src/effects` | Dunia prosedural, shader, pasca-proses, partikel |
| `src/audio` | Suara yang disintesis saat dimuat |
| `src/quality` | Deteksi GPU, pemilihan profil, penurunan mutu adaptif |
| `src/input` | `InputManager` dengan sumber keyboard dan sentuh |
| `src/platform` | `WebPlatform` dan `AndroidPlatform`: penyimpanan dan siklus hidup |
| `src/interface` | HUD, layar, pengaturan suara |

## Mutu adaptif

Sebelum dunia dibuat, permainan mengukur kemampuan GPU lalu memilih profil Low, Medium, atau High. Nama perangkat tidak dipakai. GPU yang terlalu lemah untuk 60 fps langsung memakai 30 fps yang rata. Saat bermain, waktu frame rata-rata 90 frame dibandingkan dengan anggaran. Kalau terlalu lambat, yang diturunkan berurutan: resolusi, bayangan, partikel, pantulan air, pasca-proses, detail terrain, vegetasi. Kalau semuanya habis, target menjadi 30 fps dan profil yang lebih ringan dipakai mulai sesi berikutnya.

Parameter URL untuk pemeriksaan: `?kualitas=low|medium|high` memaksa profil, `?ldr` memaksa jalur tanpa render target half float, `?uji` membuka `window.game`.

## Penerimaan Android

Diuji pada satu perangkat fisik entry-level: realme RMX3939 (Unisoc UMS9230H, Mali-G57, RAM 6 GB, Android 15, WebView 159), 30 Desember 2026, lewat Wireless Debugging. Perangkat lain belum diuji.

- [x] WebGL 2 terinisialisasi dan menu muncul
- [x] Tampilan mendatar, HUD tidak tertutup poni kamera
- [x] Kemudi, gas, dan flare bersamaan (tiga jari disuntikkan lewat DevTools, bukan jari sungguhan)
- [x] Sekitar 30 fps pada profil Low, lebar render 599 sampai 799 piksel. Adegan berat masih memunculkan sentakan singkat
- [x] Tidak ada shader gagal atau konteks GPU hilang
- [x] Memori GPU saat jeda tetap 62 sampai 66 MB selama 6 menit
- [x] Tombol Home menjeda permainan dan suara; kembali tidak melanjutkan sendiri
- [x] Mulai dingin dan bermain dengan akses internet aplikasi diblokir
- [ ] Mendatar ke arah sebaliknya, telepon masuk, dan layar terkunci
- [ ] 20 sampai 30 menit bermain tanpa penurunan akibat panas
- [ ] Perangkat menengah dan layar 90 atau 120 Hz
- [ ] Build rilis (AAB) yang sudah ditandatangani

Suara disintesis saat menu tampil. Di perangkat ini butuh sekitar 7 detik, jadi permainan yang langsung dimulai baru bersuara setelah itu.
