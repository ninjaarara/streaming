# Uji kapasitas HLS lokal

## Hasil setelah optimasi

[Data pengujian ulang](hls-vod.csv) memakai mesin dan jalur lokal yang sama. Seluruh sesi meminta video yang sama dengan waktu mulai tersebar selama dua detik. Ukuran segmen 1.061.448 byte, setara 4,246 Mbps. Pada pengujian awal 300 sesi, ukurannya sekitar 0,3% lebih kecil. Beban latar mesin dan urutan tahap dapat memengaruhi hasil.

| Sesi | Segmen per sesi | P95 awal → baru | Terlambat awal → baru | CPU Fastify awal → baru |
| ---: | ---: | ---: | ---: | ---: |
| 250 | 30 | 24 → 17 ms | 0 → 0 | 119% → 20% |
| 300 | 15 | 2.960 → 31 ms | 3.606 → 0 | 119% → 28% |
| 400 | 10 | 3.132 → 61 ms | 2.950 → 0 | 121% → 36% |

Pada uji 60 detik, 250, 400, 500 dan 600 sesi menyelesaikan seluruh 52.500 segmen tepat waktu. Di 600 sesi, Fastify melayani rata-rata 2.543 Mbps. Kolom mediaRequests menghitung permintaan HTTP Fastify ke Rust, termasuk satu playlist per sesi sukses. Dari 720 permintaan di tahap ini, 120 berupa segmen. RAM puncak Fastify 170 MiB. Angka ini tidak mencakup Redis, sumber video, Rust, sistem operasi, atau generator beban.

Uji 800 sesi dihentikan ketika RAM bebas terukur 188 MiB. Sebanyak 100 koneksi ditolak dan 37 permintaan melewati batas waktu. Ada 5.134 segmen terlambat dari 5.981 yang selesai. Tahap ini tidak menentukan batas server secara terpisah karena generator beban juga memakai mesin yang sama.

Pada kontrol 400 sesi dengan 10 segmen per sesi dan cache Fastify dimatikan, Fastify membuat 4.400 permintaan ke Rust dan 3.763 segmen terlambat. Dengan cache Fastify aktif, ada 420 permintaan dan tidak ada yang terlambat. Kontrol ini tetap memakai optimasi playlist Rust.

### Operasional

Bangun ulang server Node dan binary Rust release sebelum menjalankan layanan baru. Rust memeriksa token dan mengambil playlist sebelum menggunakan ulang hasil penulisan ulang VOD yang sesuai. Cache playlist dibatasi 8 MiB. Fastify tetap memeriksa sesi browser dan kuota sebelum membaca cache segmen. Hanya GET dengan token identik dan segmen lengkap yang diizinkan Rust yang dapat dilayani dari RAM selama maksimum 15 detik. Batas data per proses 32 MiB dan 4 MiB per segmen. Permintaan bersamaan dapat menunggu hingga 300 ms untuk pengisian pertama. Atur variabel proses `VOD_CACHE_DISABLED=true` dan restart Fastify untuk menonaktifkan cache segmen.

Keuntungan terbesar terjadi saat banyak penonton menonton bagian yang sama. Judul berbeda, URL unik tiap pengguna, respons dengan Cache-Control dari penyedia, dan pemutaran menggunakan Range dapat menghasilkan sedikit atau tanpa penghematan. Kapasitas internet perlu diuji tersendiri dengan beragam judul, posisi pemutaran acak dan generator beban di mesin terpisah. Untuk 600 sesi pada bitrate ini dengan cadangan 20%, rencanakan setidaknya 3,19 Gbps bandwidth keluar.

## Pengukuran awal sebelum optimasi

Uji 21 Desember 2026 pada Ryzen 3 5300U, RAM terdeteksi 7,35 GiB, Windows, Node 24.22.1 dan Redis 7.0.11 di Docker. Lihat [hasil per tahap](hls-local.csv). Sembilan tahap memakan waktu aktif 318,96 detik untuk 30.100 segmen. Tidak ada kegagalan HTTP atau segmen terpotong.

**250 sesi** adalah tahap tertinggi yang lolos selama 60 detik. Tahap ini mencapai 1.061 Mbps dengan CPU proses Fastify setara 1,19 inti. Pada 300 sesi, 3.606 dari 4.500 segmen melewati tenggat. Pada 400 sesi, 2.950 dari 4.000 segmen terlambat. Hasil antar tahap bervariasi karena beban mesin dan panjang pengujian berbeda. Tahap 350 dibatalkan otomatis setelah 300 gagal.

## Metode dan batasan

Setiap sesi memakai IP simulasi dan cookie berbeda. Sesi dimulai merata selama dua detik. Klien meminta halaman utama, playlist HLS bertoken dan satu segmen setiap dua detik melalui Fastify, pembatasan Redis, dan handler media Rust dalam mode release. Sumber uji menyajikan ulang satu segmen MPEG-TS sintetis 720p dari RAM melalui HTTP lokal. Bitrate tahap 300 sebesar 4,232 Mbps dan tahap lainnya 4,246 Mbps.

Kolom startupP95 mengukur waktu dari permintaan halaman hingga segmen pertama selesai. Kolom p95, p99 dan max mengukur waktu transfer segmen dalam milidetik. Kolom late menghitung segmen yang selesai lebih dari dua detik setelah jadwal permintaan, termasuk keterlambatan sebelumnya. lateUsers menghitung sesi terdampak. minFree dan peakFastifyMB dalam MiB. CPU 100% berarti satu inti. Mbps adalah rata-rata muatan video yang berhasil ditransfer.

Seluruh proses berbagi mesin. Pengujian tidak mengukur decoding, buffer player, pencarian sumber, variasi judul, DNS eksternal, TLS, jaringan internet atau CDN produksi. Keterlambatan segmen mengindikasikan risiko buffering. Uji staging dengan generator terpisah diperlukan untuk mengukur pemutaran sebenarnya.

## Mengulang pengujian

Gunakan build produksi terbaru, Rust, Docker, dan FFmpeg dengan libx264. Jalankan dari root proyek dalam PowerShell. Skrip membuat Redis sementara di loopback, lalu menghentikannya setelah pengujian. Satu putaran mewakili dua detik video. Beban berhenti naik setelah keterlambatan pertama pada suatu tahap, kegagalan transfer, atau memori bebas di bawah 240 MiB.

```powershell
npm run build
./scripts/load-hls.ps1 -Rounds 10 -Viewers 10,50,100,200,400
./scripts/load-hls.ps1 -Rounds 30 -Viewers 150,200,250
./scripts/load-hls.ps1 -Rounds 15 -Viewers 300,350
```

Gunakan parameter `-Ffmpeg` untuk menentukan lokasi executable bila perlu. Ukuran segmen hasil encoding dapat sedikit berbeda antar proses.
