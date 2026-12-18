# UjiPulih

Uji jalur pemulihan sebelum gangguan terjadi.

Saat checkout down, tim mungkin punya cara utama dan cara cadangan untuk memulihkannya. Kalau kedua cara memakai sistem login yang sama, gangguan pada login bisa membuat keduanya berhenti. UjiPulih memeriksa apakah perubahan konfigurasi menimbulkan masalah ini sebelum pull request digabung.

## Yang bisa dicoba di v0.1

UjiPulih menjalankan checkout simulasi yang awalnya gagal menerima pesanan. Runner mencoba memulihkan checkout lewat dua jalur. Jalur utama memakai Keycloak. Jalur cadangan bisa memakai akses lokal yang terpisah atau Keycloak yang sama, tergantung konfigurasi.

Setiap jalur diuji dengan sesi browser baru. Uji kontrol dilakukan saat Keycloak aktif. Setelah itu, runner menghentikan Keycloak dan mengulang pengujian. Jalur dianggap berhasil setelah checkout menerima pesanan uji.

| Konfigurasi | Keycloak aktif | Keycloak berhenti |
| --- | --- | --- |
| Baseline, cadangan memakai akses lokal | Kedua jalur berhasil | Jalur cadangan berhasil |
| Kandidat demo, cadangan ikut memakai Keycloak | Kedua jalur berhasil | Kedua jalur terhenti |

Runner menghasilkan laporan JSON. Dashboard menampilkan hasil per jalur, alasan keputusan, dan durasi setiap percobaan. Durasi berasal dari lab lokal.

## Jalankan proyek

Siapkan **Node.js 24**, npm, dan **Docker Compose**. Di Windows, kamu bisa memakai Docker Desktop dengan Linux containers. Jalankan perintah dari direktori proyek. Port **3080** dan **3081** harus tersedia. Biarkan Docker berjalan selama pengujian.

```sh
npm ci
npx playwright install chromium
npm run demo
```

Pada Linux yang belum punya dependensi browser, gunakan `npx playwright install --with-deps chromium`. Pada run pertama Docker akan mengunduh image Keycloak.

Demo berhasil ketika mendeteksi regresi yang sengaja ada di konfigurasi kandidat. Laporannya tersimpan di `artifacts/ujipulih-report.json`. Docker Compose membuat satu proyek sementara khusus untuk run itu dan membersihkannya setelah uji selesai.

Gunakan terminal terpisah untuk menjalankan dashboard.

```sh
npm run dev
```

Buka [http://localhost:3000](http://localhost:3000), lalu pilih **Lihat contoh** atau buka laporan hasil run sendiri. Pemilihan laporan berlangsung di browser. Kredensial lab bersifat tetap dan melayani simulasi lokal. Checkout dan Keycloak lab mendengarkan di alamat loopback.

### Periksa konfigurasi sendiri

```sh
npm run verify -- --baseline lab/access.yml --candidate examples/shared-login.yml
```

| Kode keluar | Arti saat menjalankan `verify` |
| --- | --- |
| `0` | Kandidat masih punya jalur pemulihan saat SSO berhenti |
| `1` | Jalur terakhir yang berfungsi di baseline putus di kandidat |
| `2` | Hasil belum meyakinkan atau lab gagal dijalankan |

Untuk mencoba kasus yang lulus, pakai `lab/access.yml` sebagai baseline dan kandidat. Untuk memeriksa perubahan di GitHub, jadikan konfigurasi awal sebagai commit pertama di `main`. Kemudian buat PR yang mengubah `backupAuth` dari `local` menjadi `sso` di `lab/access.yml`. Workflow **Recovery check** mengambil konfigurasi awal dari commit dasar PR dan menjalankan keduanya memakai runner yang sama. Buka artifact **ujipulih-recovery-report** di halaman run untuk melihat detail. Di pengaturan GitHub, tim bisa menjadikan job **recovery-check** sebagai pemeriksaan wajib sebelum merge.

## Struktur dan stack

| Lokasi | Isi |
| --- | --- |
| `src/` | CLI TypeScript, runner Docker Compose dan Playwright, checkout lab, serta aturan keputusan |
| `lab/` | Konfigurasi akses checkout dan realm Keycloak lokal |
| `scenarios/` | Kebijakan uji gangguan SSO |
| `app/` | Dashboard Next.js untuk membuka laporan |
| `examples/` | Konfigurasi kandidat yang memperkenalkan regresi |
| `.github/workflows/` | Pemeriksaan GitHub Actions pada pull request |
| `tests/` | Tes unit Vitest untuk keputusan pemeriksaan |

Konfigurasi YAML dan laporan JSON divalidasi dengan Zod. Pengujian checkout menjalankan permintaan HTTP melalui Playwright. Uji saat Keycloak aktif dan saat Keycloak berhenti menggunakan harness yang sama.

```sh
npm run check
npm test
npm run build
```

## Roadmap

| Tahap | Status | Deliverable dan kriteria selesai |
| --- | --- | --- |
| **TP01 · Lab dan pemeriksaan PR** | Tersedia di v0.1 | Buktikan satu kegagalan SSO memutus kandidat, sementara baseline masih bisa memulihkan checkout. Sertakan laporan, dashboard, dan workflow PR. |
| **TP02 · Skenario dan diagnosis** | Direncanakan | Tambah gangguan registry. Petakan dependensi setiap langkah pemulihan dan tampilkan dependensi yang memutus beberapa jalur sekaligus. |
| **TP03 · GitOps dengan Kubernetes** | Direncanakan | Jalankan checkout dan jalur pemulihan di cluster `kind` dengan Argo CD. Verifikasi pemulihan lewat transaksi uji pada deployment yang benar-benar berjalan. |
| **TP04 · Riwayat pengujian** | Direncanakan | Kirim laporan dari CI ke NestJS dan simpan metadata run di PostgreSQL. Dashboard menampilkan riwayat pemeriksaan per commit dan per skenario. |
| **TP05 · Validasi tim pengguna** | Direncanakan | Coba satu runbook di staging bersama tim platform. Ukur waktu menambahkan skenario, lamanya pemeriksaan PR, dan temuan yang bisa diperbaiki lewat perubahan konfigurasi. |

## Dokumen produk

Baca [PRD.md](PRD.md) untuk latar belakang, pengguna, ruang lingkup, aturan keputusan, dan kriteria penerimaan.

## Referensi

- [Laporan Cloudflare tentang dependensi yang menghambat pemulihan saat insiden](https://blog.cloudflare.com/fail-small-resilience-plan/)
- [Panduan Microsoft untuk menguji akses administratif darurat](https://learn.microsoft.com/en-us/entra/identity/role-based-access-control/security-emergency-access)
- [Dokumentasi kontainer Keycloak](https://www.keycloak.org/server/containers)
