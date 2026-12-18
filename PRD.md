# PRD UjiPulih

| | |
| --- | --- |
| Versi | 0.1 |
| Pemilik produk | Bryan Torisi Siagian |
| Pengguna awal | Engineer DevOps, SRE, dan platform engineering |
| Lingkungan awal | Lab lokal dan GitHub Actions |

## Latar belakang

Ketika aplikasi down, tim operasional perlu menjalankan langkah pemulihan. Biasanya tim menyediakan jalur utama dan jalur cadangan. Kedua jalur bisa terlihat berfungsi saat sistem normal, walaupun sama-sama bergantung pada satu sistem login. Cloudflare pernah melaporkan bahwa kendala akses dan dependensi yang saling terkait memperlambat timnya ketika memulihkan layanan. [Laporan Cloudflare](https://blog.cloudflare.com/fail-small-resilience-plan/)

## Masalah

Sebuah perubahan konfigurasi bisa membuat akses cadangan memakai sistem login yang sama dengan akses utama. Pengujian biasa tetap lulus ketika login berfungsi. Saat login ikut mati, tim kehilangan kedua jalur. Kalau layanan yang terganggu adalah checkout, tim harus memulihkan akses operasional sebelum pesanan baru bisa diproses.

## Tujuan produk

Bantu reviewer menemukan perubahan yang menghilangkan jalur pemulihan selama gangguan dependensi. UjiPulih membandingkan konfigurasi baseline dan kandidat dalam skenario gangguan yang sama, menjalankan langkah pemulihan, dan memeriksa hasil yang dibutuhkan pengguna aplikasi.

Pembeda proyek yang ingin dibuktikan adalah satu pemeriksaan PR yang memadukan konfigurasi sebelum dan sesudah, kegagalan dependensi yang disengaja, sesi operator baru, dan hasil transaksi setelah pemulihan.

## Pengguna dan kebutuhan

| Pengguna | Kebutuhan |
| --- | --- |
| Engineer DevOps atau platform | Mengetahui jalur yang masih bisa dipakai jika sistem login utama mati. |
| Reviewer PR | Memahami perubahan yang memutus jalur cadangan beserta hasil percobaan yang membuktikannya. |
| Penanggung jawab layanan | Mendapat bukti bahwa checkout kembali menerima pesanan di lab setelah langkah pemulihan selesai. |

## Alur MVP

1. Runner membaca konfigurasi akses dari baseline dan kandidat. Dalam uji PR, baseline berasal dari commit dasar PR.
2. Runner menyalakan Keycloak dan mencoba jalur utama serta jalur cadangan dari browser baru untuk kedua konfigurasi.
3. Runner menghentikan Keycloak, memastikan endpoint-nya tidak bisa dijangkau, lalu mengulang percobaan. Setiap percobaan memulai checkout dari keadaan gagal menerima pesanan.
4. Jika operator bisa masuk, runner menjalankan tindakan pemulihan lalu mengirim pesanan uji. Respons checkout menentukan apakah jalur benar-benar berhasil.
5. Runner mencatat status per percobaan, menulis laporan JSON, dan memberi keputusan ke CI. Reviewer bisa membuka laporan di dashboard.

## Persyaratan dan kriteria penerimaan

| Kebutuhan | Kriteria penerimaan |
| --- | --- |
| Simulasikan gangguan SSO | Keycloak hidup pada uji kontrol lalu berhenti pada fase gangguan. Runner memeriksa bahwa endpoint SSO tidak merespons sebelum melanjutkan. |
| Hindari sesi yang masih tersimpan | Playwright memakai konteks browser baru di setiap percobaan. |
| Uji kesiapan aplikasi | Checkout merespons 503 sebelum pemulihan dan menerima pesanan uji dengan respons 201 setelah tindakan berhasil. |
| Tangkap regresi | Saat baseline masih punya satu jalur dan kandidat kehilangan keduanya hanya ketika SSO berhenti, hasilnya `regression`. |
| Luluskan cadangan yang masih berfungsi | Saat kedua konfigurasi masih memenuhi jumlah jalur minimum, hasilnya `pass`. |
| Tangani bukti yang belum cukup | Uji kontrol gagal, bukti gangguan kurang, atau baseline sudah kehilangan semua jalur menghasilkan `inconclusive`. |
| Tampilkan bukti | JSON dan dashboard memperlihatkan hasil jalur utama serta cadangan pada kedua fase untuk baseline dan kandidat. |

## Batas MVP

Implementasi awal menguji satu layanan contoh, dua jalur, dan satu jenis gangguan. Konfigurasi yang dibandingkan pada PR adalah pilihan autentikasi jalur cadangan di `lab/access.yml`. Harness checkout dan runner berasal dari checkout kandidat. Waktu yang diukur adalah waktu percobaan di lab. Integrasi infrastruktur produksi, pemetaan dependensi umum, serta riwayat lintas PR ada di roadmap.

## Nilai bisnis dan cara mengukurnya

Tim bisa memperbaiki konfigurasi saat masih di pull request, sebelum perubahan itu berpotensi memperpanjang gangguan pada layanan yang menerima pesanan. Sebagai validasi awal, ukur apakah dua kasus yang disengaja terklasifikasi sesuai harapan, berapa lama pemeriksaan CI berjalan, dan apakah reviewer bisa menemukan jalur yang putus dari laporannya. Dampak terhadap downtime produksi perlu divalidasi lewat uji bersama tim pengguna.

## Risiko produk

| Risiko | Respons |
| --- | --- |
| Harness uji ikut berubah dalam PR | Perlakukan perubahan runner dan workflow sebagai bagian yang perlu direview. Baseline konfigurasi diambil dari commit dasar PR. |
| Gangguan browser dianggap regresi sistem | Jalankan uji kontrol saat SSO hidup. Ketika bukti tidak cukup, laporkan `inconclusive`. |
| Skenario lab terlalu berbeda dari alur operasional | Mulai dari satu runbook staging dan verifikasi tindakan pemulihan sampai ke transaksi uji pada tahap GitOps. |
