# DESIGN.md: arah visual RABmate AI

Arah ini dipilih pemilik produk pada 2026-11-27 ("Grafit & Stabilo"). Ia menggantikan "Tinta &
Stabilo" (2026-10-23): kerangka dan motif stabilo tetap, warna tinta biru diganti grafit, dan
navigasi serta alur kerja dirombak. Draf disusun agen dari empat konsep dan beberapa palet yang
dipilih pemilik. Semua pekerjaan UI membaca berkas ini dulu, lalu menerapkan filter antislop di
atasnya.

## Identitas

RABmate AI adalah alat kerja untuk menyusun RAB, mengelola harga bersumber, dan menerbitkan
dokumen proyek (penawaran, invoice, SPK, BAST) bagi tim estimasi, proyek, dan keuangan di
Indonesia. Layarnya padat angka uang, dan dokumen yang dihasilkannya dicetak atau dikirim ke
klien.

## Kepribadian

Presisi, tenang, dan bisa dipercaya, seperti meja kerja estimator: pensil grafit, kertas, dan
stabilo kuning. Bukan "aplikasi teknologi", bukan dasbor futuristis.

## Bacaan desain dan dial

Aplikasi kerja estimasi biaya dan dokumen untuk estimator, PM, approver, dan finance, bergaya
kertas kerja yang tenang dan presisi.

**Dial: ENERGY 1 / RHYTHM 2 / MOTION 1**

- ENERGY 1: layar kerja yang padat data; tampilan tidak boleh berteriak.
- RHYTHM 2: konsisten, dengan variasi yang disengaja (satu titik fokus per layar, kartu
  sekunder lebih kecil).
- MOTION 1: hanya transisi hover dan fokus, ditambah indikator memuat yang memang menandai proses.

## Motif identitas

1. **Grafit.** Satu warna kerja netral untuk tombol utama, navigasi aktif, dan cincin fokus,
   seperti pensil di atas kertas. Tidak ada warna merek lain di layar.
2. **Stabilo pada angka yang menentukan.** Seperti estimator menyorot angka di RAB cetak, satu
   angka terpenting di tiap layar diberi latar kuning stabilo: grand total RAB, total penawaran,
   sisa tagihan invoice (total tagihan selama belum terbit), total dokumen terbit, dan sisa tagihan
   di dashboard. Ini satu-satunya warna aksen. Komponennya `KeyFigure` (`components/ui/KeyFigure.tsx`).

## Palet

Inti: grafit dan netral kertas. Aksen: stabilo kuning. Status (sukses, peringatan, bahaya) hanya
untuk status. Semua pasangan teks lolos WCAG AA (diperiksa dengan `contrast-check.py` antislop;
rasio di kolom terakhir, terang / gelap).

| Peran | Terang | Gelap | Dipakai untuk | Kontras |
|---|---|---|---|---|
| Latar (kertas) | `#F5F5F3` | `#14191E` | Kanvas halaman | |
| Permukaan | `#FFFFFF` | `#1B2229` | Kartu, tabel, dialog | |
| Permukaan redup | `#ECECE8` | `#222A32` | Kepala tabel, hover, isian netral | |
| Garis rambut | `#E0E0DC` | `#2C353E` | Pemisah kartu dan baris (dekoratif) | |
| Garis kontrol | `#80868E` | `#6E7A86` | Batas input, checkbox, select | 3,4 / 3,7 (≥ 3:1) |
| Teks | `#1E252C` | `#E9EDF1` | Teks utama | 14,2 / 15,0 |
| Teks redup | `#5A636D` | `#9AA5B1` | Label, keterangan | 5,6 / 7,1 |
| Grafit (utama) | `#2F3A45` | `#C3CDD8` | Tombol utama, navigasi aktif, cincin fokus | 10,6 / 11,0 |
| Grafit hover | `#222B34` | `#D6DEE6` | Hover tombol utama | |
| Teks di atas grafit | `#FFFFFF` | `#14191E` | Label tombol utama | 11,6 / 11,0 |
| Grafit lembut | `#E6E9ED` | `#232C35` | Inisial avatar, ikon keadaan kosong | 9,5 / 8,8 |
| Stabilo (aksen) | `#F5C02E` | `#F5C02E` | Latar satu angka terpenting per layar | |
| Teks di atas stabilo | `#1E252C` | `#14191E` | Angka yang disorot | 9,2 / 10,5 |
| Sukses | `#166534` / latar `#E7F3EA` | `#6EDC98` / `#13261C` | Disetujui, terbit, lunas | 6,3 / 9,4 |
| Peringatan | `#9A3412` / latar `#FBEDE3` | `#FDBA74` / `#2B1D12` | Perlu perhatian (sengaja jingga, beda dari stabilo) | 6,4 / 9,7 |
| Bahaya | `#B42318` / latar `#FBEAE8` | `#FCA5A5` / `#2E1616` | Galat, tolak, batal; tombol hapus | 5,7 / 8,9 |

Aturan pakai:

- Stabilo: paling banyak satu per layar, hanya untuk angka atau fakta penentu. Tidak untuk
  tombol, ikon, garis, latar kartu, atau hiasan. Dua pengecualian yang disengaja: di halaman
  masuk stabilo menandai frasa inti produk ("satu tempat"), dan teks yang diseleksi pengguna
  memakai stabilo transparan seperti coretan stabilo sungguhan.
- Sidebar adalah "sampul" grafit buku kerja: latar `#1E252C` (gelap `#0D1115`), teks `#EEF0F2`,
  teks redup `#AEB6BF`. Halaman aktif tampil sebagai tab kertas (`#F5F5F3`, teks `#2F3A45`); di
  tema gelap tab aktif memakai grafit terang `#C3CDD8` dengan teks `#14191E`.
- Tautan: karena grafit hampir sewarna teks, tautan di dalam teks selalu bergaris bawah. Warna
  saja tidak boleh menjadi satu-satunya penanda tautan.
- Grafit: paling banyak satu tombol utama per tampilan; tombol lain sekunder atau ghost.
- Tanpa gradien, glow, latar grid, atau glassmorphism.

## Tipografi

**Plus Jakarta Sans** (Tokotype, lisensi OFL), dirancang untuk identitas kota Jakarta: huruf
lokal yang lebar, terbuka, dan jelas untuk layar padat. Bobot 400 (teks), 500 (label), 600
(judul bagian), 700 (judul halaman dan angka penentu). Angka uang selalu tabular agar kolom rata.
Ukuran judul mengecil di ponsel.

## Bentuk dan kedalaman

- Radius: 6px untuk kontrol (tombol, input), 10px untuk kartu dan dialog. Bentuk pil hanya untuk
  badge status.
- Bayangan: hanya untuk lapisan yang melayang (menu, dialog, toast, palet perintah). Kartu tetap
  datar dengan garis rambut.
- Header menempel solid, tanpa blur.

## Navigasi dan alur kerja

- **Menu dikelompokkan per tahap kerja**, bukan sebelas menu setara:
  - Dashboard
  - Kerja: Proyek, RAB, Approval
  - Penjualan: Penawaran, Invoice & Pembayaran
  - Lapangan: SPK & BAST
  - Referensi: Katalog Harga, Klien, Dokumen
  - Pengaturan (di bawah, terpisah)
  Label kelompok kecil dan redup; menu tetap tampil semua, tanpa lipatan.
- **Palet perintah (Ctrl+K / Cmd+K)**: cari proyek, RAB, klien, dan dokumen terbit, lalu lompat ke
  sana; juga perintah umum seperti "Buat proyek" dan "Buat RAB". Bisa dibuka dari tombol cari di
  header untuk pengguna tanpa papan ketik.
- **RAB diedit langsung di tabel.** Volume dan harga satuan diubah di sel; Enter menyimpan, Esc
  membatalkan, Tab pindah sel. Dialog item tetap ada untuk isian lengkap (spesifikasi, sumber
  harga). Total dihitung server setelah simpan, bukan di browser.
- **Langkah berikutnya selalu tampil** di layar detail (RAB, penawaran, SPK, invoice) sebagai satu
  baris dengan satu tombol, misalnya "RAB disetujui. Buat penawaran". Hanya ditampilkan bila
  pengguna punya izin untuk langkah itu.
- **Ponsel**: tabel lebar berubah menjadi daftar kartu per baris; target sentuh minimal 44px;
  sidebar menjadi laci.

## Tema

Terang dan gelap sama-sama didukung, dengan pilihan Ikuti sistem / Terang / Gelap. Tidak ada
alasan produk untuk memaksakan satu tema.

## Ikon

Tetap Lucide (sudah dipakai di seluruh kode). Setiap ikon harus relevan dengan isinya; bila tidak
ada yang relevan, tanpa ikon.
