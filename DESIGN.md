# DESIGN.md: arah visual RABmate AI

Arah ini dipilih pemilik produk pada 2026-11-28: seluruh aplikasi mengikuti contoh dashboard yang
ia berikan (gaya shadcn/ui, netral). Ia menggantikan "Grafit & Stabilo" (2026-11-27). Isi di
bawah adalah transkripsi contoh itu ke RABmate; keputusan yang tidak ada di contoh ditandai dan
dipilih pemilik: shadcn/ui dipasang sungguhan, stabilo dihapus, dan grafik dashboard menampilkan
tagihan terhadap pembayaran. Semua pekerjaan UI membaca berkas ini dulu, lalu menerapkan filter
antislop di atasnya.

## Identitas

RABmate AI adalah alat kerja untuk menyusun RAB, mengelola harga bersumber, dan menerbitkan
dokumen proyek (penawaran, invoice, SPK, BAST) bagi tim estimasi, proyek, dan keuangan di
Indonesia. Layarnya padat angka uang.

## Kepribadian

Netral, rapi, dan tenang seperti dasbor kerja modern: permukaan putih, garis tipis, teks hitam,
dan abu-abu untuk keterangan. Tidak ada warna merek; warna hanya untuk status dan grafik.

## Bacaan desain dan dial

Aplikasi kerja estimasi biaya dan dokumen untuk estimator, PM, approver, dan finance, dalam
bahasa visual shadcn/ui netral seperti contoh pemilik.

**Dial: ENERGY 1 / RHYTHM 2 / MOTION 1**

- ENERGY 1: layar kerja padat data; tampilan tidak berteriak.
- RHYTHM 2: kartu seragam, dengan satu bagian lebar (grafik) dan dua kolom di bawahnya.
- MOTION 1: hanya transisi hover dan fokus, buka-tutup sidebar, dan indikator memuat.
  Pengecualian: halaman login, meniru "Modern Animated Sign In" dari 21st.dev atas permintaan
  pemilik produk. Formulir muncul dengan sapuan sekali jalan, bingkai isian menyala mengikuti kursor,
  riak berdenyut, dan sembilan ikon berwarna (lima dokumen plus hitung, klien, proyek, pembayaran)
  mengorbit. Hanya di halaman ini ikon boleh berwarna. Semua gerak berhenti bila sistem meminta gerak
  dikurangi.

## Motif identitas

**Kartu bertajuk dengan ikon di kanan.** Setiap kartu ringkasan punya judul kecil di kiri dan ikon
Lucide abu-abu di kanan, angka besar tabular, lalu satu baris keterangan abu-abu. Ini satu-satunya
pola dekoratif; ikon harus relevan dengan angkanya.

## Palet

Token warna mengikuti shadcn/ui "neutral" (OKLCH), terang dan gelap, sehingga komponen shadcn dan
komponen lama RABmate memakai warna yang sama. Nama token RABmate yang lama (`surface`, `danger`,
`border-control`) tetap ada sebagai alias ke token shadcn.

| Peran | Token shadcn | Terang | Gelap |
|---|---|---|---|
| Latar halaman | `--background` | putih | hampir hitam |
| Kartu, tabel, dialog | `--card` | putih | abu sangat gelap |
| Isian netral, kepala tabel | `--muted` | abu sangat terang | abu gelap |
| Teks utama | `--foreground` | hampir hitam | hampir putih |
| Teks keterangan | `--muted-foreground` | abu sedang | abu terang |
| Tombol utama, navigasi aktif | `--primary` | hampir hitam | hampir putih |
| Garis | `--border`, `--input` | abu terang | putih transparan |
| Bahaya | `--destructive` | merah | merah terang |

Status sukses dan peringatan (hijau, jingga) tetap dari palet RABmate karena shadcn tidak
memilikinya; keduanya hanya untuk badge status. Semua pasangan teks lolos WCAG AA.

Aturan pakai:

- Tombol utama paling banyak satu per tampilan; tombol lain `outline`, `secondary`, atau `ghost`.
- Tanpa gradien, glow, latar grid, atau glassmorphism. Satu pengecualian: isian area grafik
  memudar ke transparan supaya volume pembayaran terbaca tanpa menutupi garis tagihan.
- Tautan di dalam teks bergaris bawah, karena warna tautan sama dengan teks.

## Tipografi

**Plus Jakarta Sans** tetap dipakai (contoh tidak menentukan huruf). Bobot 400 untuk teks, 500
untuk judul kartu dan label, 600 untuk judul halaman dan angka ringkasan. Angka uang selalu
tabular.

## Bentuk dan kedalaman

- Radius mengikuti shadcn: `--radius` 0,625rem; kartu `rounded-xl`, kontrol `rounded-md`.
- Kartu memakai garis tipis dan bayangan sangat halus (`shadow-sm`) seperti contoh.
- Header menempel solid dengan garis bawah, tinggi 64px.
- Garis input (`--input`) lebih gelap dari bawaan shadcn agar batas kolom isian terlihat (3:1).

## Tata letak dan navigasi

- **Sidebar shadcn yang bisa diciutkan** jadi deret ikon (tombol di header, atau Ctrl+B). Di ponsel
  sidebar menjadi laci. Menu dikelompokkan per tahap kerja:
  - Dashboard
  - Kerja: Proyek, RAB, Approval
  - Penjualan: Penawaran, Invoice & Pembayaran
  - Lapangan: SPK & BAST
  - Referensi: Katalog Harga, Klien, Dokumen
  - Bawah: Pengaturan. Menu akun (nama, peran, tema, keluar) ada di avatar header.
- **Header**: tombol sidebar, judul halaman (di dashboard: "Selamat datang kembali, <nama depan>"),
  lalu di kanan tombol cari (palet perintah Ctrl+K) dan avatar inisial pengguna.
- **Dashboard** mengikuti contoh: empat kartu ringkasan, grafik area "Tagihan dan pembayaran"
  enam bulan, lalu dua kolom "Proyek berjalan" (progres tahap) dan "Aktivitas terakhir".
  "Perlu tindakan" tetap ada di bawah kartu ringkasan karena itu inti kerja harian.
- Halaman lain memakai kartu, tabel, badge, dan tombol yang sama.

## Data yang ditampilkan harus nyata

- Keterangan di kartu ringkasan berasal dari data (misalnya "3 berjalan · 2 prospek"), bukan
  perbandingan "+2 dari bulan lalu" yang tidak tersedia.
- Progres proyek adalah jumlah tahap alur kerja yang sudah selesai (RAB disetujui, penawaran
  diterima, SPK terbit, BAST akhir terbit, lunas), bukan perkiraan persentase pekerjaan.
- Avatar memakai inisial nama; aplikasi tidak menyimpan foto pengguna.
- Tidak ada tombol notifikasi karena fiturnya belum ada.

## Tema

Terang dan gelap, dengan pilihan Ikuti sistem / Terang / Gelap di menu pengguna.

## Ikon

Lucide, relevan dengan isinya; bila tidak ada yang relevan, tanpa ikon.
