# SuraWeb

SuraWeb adalah aplikasi untuk menjelajahi film, serial TV, dan anime. Proyek ini menggunakan React, Fastify, dan Vite.

## Struktur proyek

| Direktori | Isi |
| --- | --- |
| [src/client](src/client/) | Antarmuka React, pemutar video, aset, dan terjemahan |
| [src/server](src/server/) | Server Fastify, rute API, dan cache |
| [services/movies-engine](services/movies-engine/) | Pencarian sumber video dan subtitle |
| [services/streaming-api](services/streaming-api/) | API Rust dan proxy media |
| [scripts](scripts/) | Skrip untuk menjalankan layanan dan menguji beban |
| [docs/performance](docs/performance/) | Metode pengujian HLS, hasil perbandingan, dan data CSV |

## Menjalankan aplikasi

Pasang dependensi dan jalankan server pengembangan:

```sh
npm install
npm run dev
```

Untuk membuat dan menjalankan build produksi:

```sh
npm run build
npm run start
```

Salin `.env.example` ke `.env` dan sesuaikan konfigurasi sebelum menjalankan aplikasi. Beberapa fitur membutuhkan layanan backend dan kunci API.

### Menjalankan semua layanan secara lokal

Siapkan PostgreSQL khusus proyek dan isi `DATABASE_URL`, `ADMIN_API_TOKEN`, `MEDIA_SIGN_KEY`, `LIGHTWEIGHT_API_TOKEN`, serta `SESSION_SECRET` di `.env`. Gunakan rahasia acak berbeda dengan panjang minimal 32 karakter. `LIGHTWEIGHT_API_TOKEN` harus sama dengan token admin lokal.

Setelah `npm run build`, jalankan `./scripts/start-all.ps1`. Port bawaan web adalah 5183, Movies Engine 3001, Streaming API 8081, dan admin API 8084. Log layanan tersimpan di direktori temp Windows dengan awalan `suraweb-`.

Untuk Streaming API yang lebih efisien, jalankan `cargo build --release --bin lightweight-api`
di `services/streaming-api`. Launcher memilih binary release jika tersedia.
Atur `STREAMING_API_BUILD=debug` untuk memakai binary debug.

## Katalog dan pembatasan request di VPS

Gunakan `VITE_STANDALONE=false` saat build dan jalankan Fastify untuk melayani Home.
Pasang dependensi dengan `npm ci --include=dev` di direktori rilis baru, jalankan
`npm run build`, lalu arahkan layanan ke rilis itu dan restart proses Node.
Pertahankan file aset versi sebelumnya selama transisi agar tab lama masih dapat memuatnya.

Isi `REDIS_URL` di lingkungan server dengan alamat Redis privat yang sama untuk semua
replika dalam satu deployment. Gunakan database terpisah untuk pengujian. Redis
menyimpan katalog publik dan penghitung per IP. Saat Redis kosong atau terputus,
setiap proses memakai RAM sendiri sehingga kuota tidak lagi terkoordinasi.
Aktifkan `LOCAL_CLOUDFLARE_TUNNEL=true` hanya jika cloudflared terhubung langsung
ke Fastify lewat loopback dan origin tidak bisa diakses publik secara langsung.

Gunakan `SESSION_SECRET` yang sama pada semua replika. Server production menolak
startup jika rahasia sesi atau token Streaming API belum dikonfigurasi dengan benar.
Letakkan Movies Engine dan Streaming API di jaringan privat. Gunakan HTTPS pada
reverse proxy dan batasi akses ke port admin. Movies Engine membatasi empat
pencarian source aktif dan dua belas pekerjaan menunggu per proses. Saat penuh,
layanan mengembalikan HTTP 503 agar klien dapat mencoba kembali.

Halaman selain Home dan modul HLS dimuat saat dibutuhkan. Service worker menyimpan
kode rute yang sudah dikunjungi untuk penggunaan berikutnya.

Untuk menguji dua replika, atur `TEST_REDIS_URL` ke Redis pengujian, kosongkan
`REDIS_URL`, lalu jalankan `npm test`.

Atur `TEST_HOME_BURST=1000` untuk menyimulasikan 1.000 permintaan Home bersamaan
melalui Fastify dengan data tiruan. Tes ini memeriksa penggabungan permintaan
katalog. Kapasitas pemutaran video perlu diukur terpisah di lingkungan staging.

Build mode server menghasilkan berkas Brotli dan gzip di samping JS dan CSS.
Sertakan berkas `.br` dan `.gz` saat menyalin aset. Fastify memilih format sesuai
dukungan browser. Hanya aset dengan hash pada nama berkas yang disimpan selama
satu tahun. HTML dengan cookie sesi harus tetap privat di reverse proxy.

Permintaan rating dan panduan orang tua untuk judul yang sama berbagi satu
pekerjaan per layanan. Masing-masing layanan menerima hingga 16 judul aktif
per proses. Saat penuh, respons 503 menyertakan `Retry-After` selama 5 detik.
Log produksi mencatat rute yang gagal atau membutuhkan setidaknya satu detik
tanpa menyertakan IP dan parameter URL. Pantau jumlah respons 429 dan 503,
latensi p95, CPU, memori, dan bandwidth sebelum menaikkan batas.

## Pengujian streaming

Jalankan [skrip pengujian HLS](scripts/load-hls.ps1) setelah membuat build produksi.
[Panduan dan hasil pengujian](docs/performance/README.md) menjelaskan prasyarat,
cara mengulang pengujian, dan batas penerapan hasil lokal pada server produksi.

## Lisensi

Lihat [LICENSE.md](LICENSE.md) untuk ketentuan penggunaan dan distribusi.
