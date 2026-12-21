# PRD: Platform Statistik Olahraga dan Tidur

21 Des 2026 · @Orang Ganteng

## Latar belakang dan tujuan

Web app pribadi yang mengubah screenshot olahraga dan tidur menjadi statistik, lalu membandingkan beberapa sesi dengan bantuan AI. Datanya kini saya asumsikan tersebar di aplikasi yang berbeda dan sulit dilihat bersama.

**Tujuan versi 1**

- Menyimpan data dari screenshot tanpa mengetik ulang.
- Melihat tren olahraga dan tidur di satu tempat.
- Membandingkan sesi yang dipilih, termasuk tidur malam sebelumnya.

**Bukan bagian versi 1**

- Registrasi dan banyak pengguna.
- Integrasi langsung ke Strava, jam tangan, atau Health Connect.
- Aplikasi mobile native, notifikasi, dan fitur sosial.
- Saran medis atau diagnosis.

## Alur dan fitur

Alur utama: login, upload screenshot, AI mengekstrak, pengguna mengoreksi, simpan, lalu lihat statistik.

| ID | Fitur | Selesai bila |
| --- | --- | --- |
| F1 | Login satu akun | Tanpa login, data dan gambar tidak bisa diakses |
| F2 | Upload gambar | Menerima JPG, PNG, WebP dengan total maksimal 4 MB per request (semua gambar digabung); format atau ukuran berlebih ditolak dengan pesan jelas di browser dan server |
| F3 | Ekstraksi AI | Jenis (olahraga atau tidur) terdeteksi dan form terisi; yang tidak terlihat dibiarkan kosong |
| F4 | Koreksi dan simpan | Tidak ada data tersimpan sebelum pengguna menekan Simpan |
| F5 | Cegah duplikat | Gambar yang sama persis ditolak; sesi dengan waktu mulai sama diberi peringatan |
| F6 | Kelola data | Sesi bisa diedit dan dihapus, beserta gambarnya |
| F7 | Dashboard | Grafik tren dengan filter jenis dan rentang tanggal |
| F8 | Bandingkan sesi | 2 sampai 10 sesi dipilih; tabel selisih dari kode, penjelasan dari AI |

Jika ekstraksi gagal, pengguna bisa mencoba lagi atau mengisi form manual. Untuk kurang dari 5 sesi, analisis hanya menjelaskan perubahan dan tidak menyimpulkan pola.

## Arsitektur dan data

Next.js menangani tampilan sekaligus backend, dan Supabase menyimpan login, gambar, serta data. Kunci API AI hanya ada di server.

*Diagram: Data baru tersimpan setelah dikoreksi pengguna (arsitektur aplikasi)*

Browser berkomunikasi dengan server, dan server yang memanggil AI serta menulis ke Supabase. Hasil JSON kembali ke form koreksi sebelum disimpan; file gambar dikirim ulang saat pengguna menekan Simpan agar tidak ada file yatim bila dibatalkan.

| Data | Field utama |
| --- | --- |
| Olahraga | jenis, waktu mulai, durasi (detik), jarak (meter), detak jantung rata-rata dan maksimum (bpm), kalori |
| Tidur | waktu tidur dan bangun, durasi (menit), deep, REM, light (menit), frekuensi bangun, skor |
| Umum | id, gambar sumber, hash gambar, JSON asli AI, waktu dibuat |

Pace dihitung dari durasi dan jarak, bukan disimpan. Waktu memakai zona Asia/Bangkok. Field selain jenis dan waktu boleh kosong. Skor tidur antar aplikasi tidak dibandingkan karena cara hitungnya bisa berbeda.

**Pendekatan yang dipertimbangkan**

| Pendekatan | Untung | Rugi | Keputusan |
| --- | --- | --- | --- |
| Next.js + Supabase online | Bisa dipakai dari HP di mana saja | Perlu hosting dan login | Dipilih |
| Streamlit + SQLite lokal | Paling cepat jadi | Terikat ke laptop | Tidak dipilih |
| FastAPI + React | Paling fleksibel | Paling banyak pekerjaan | Tidak dipilih |

## Sukses, risiko, dan tahapan

Angka target berikut adalah usulan dan diuji dengan 20 screenshot asli:

- Minimal 90% field yang terlihat terbaca benar.
- Upload sampai tersimpan kurang dari 1 menit.
- Tidak ada angka karangan untuk field yang tidak terlihat.

| Risiko | Penanganan |
| --- | --- |
| AI salah membaca angka atau satuan | Layar koreksi dan validasi rentang di server |
| Data kesehatan bocor | Login, penyimpanan privat, aturan akses per baris |
| Gambar dikirim ke penyedia AI | Potong bagian berisi nama atau lokasi; cek kebijakan data penyedia |
| Biaya AI membengkak | Batas pengeluaran di akun API |
| Proyek gratis Supabase bisa dijeda bila lama tidak dipakai | Cek ketentuan paket sebelum mulai |

**Tahapan**

1. Uji ekstraksi pada screenshot asli, sebelum membangun aplikasinya.
2. Login, upload, koreksi, dan simpan (F1 sampai F6).
3. Dashboard (F7).
4. Perbandingan dan analisis AI (F8).

**Pertanyaan terbuka**

- [ ] Aplikasi atau jam tangan apa sumber screenshot-nya?
- [ ] Jenis olahraga apa saja? Olahraga beban perlu field set, repetisi, dan berat.
- [x] Penyedia AI mana yang dipakai? Dipilih: **Gemini API** (paket gratis, default `gemini-3.8-flash`, env `GEMINI_MODEL`). Catatan privasi: pada paket gratis, cek kebijakan penggunaan data Google dan tetap potong nama/foto/lokasi sebelum upload.
