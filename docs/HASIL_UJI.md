# Hasil Uji Sistem

Tanggal uji: 2026-12-01, diuji ulang dengan aplikasi GUI pada 2026-12-08 (semua tanggal data relatif terhadap hari uji, jadi angka tanggal akan berbeda bila diuji ulang).
Lingkungan: MySQL 8.0.44, MongoDB 9.0.4 + mongosh 2.14.3, Node.js 26 (express 5, mysql2 3, mongodb 6).
Aplikasi terhubung ke MySQL sebagai `app_streaming` (bukan root).

## 1. Ringkasan

| Langkah | Pengujian | Hasil |
|---|---|---|
| Statis | `node --check app/server.js`, tidak ada tanggal statis yang memengaruhi skenario, tidak ada kredensial di kode aplikasi, `.env` di `.gitignore`, `erd.drawio` XML valid | LULUS |
| MySQL | `01_ddl` → `02_objek` → `03_dml` → `04_dcl` → `06_optimasi` tanpa error | LULUS |
| MySQL | Status langganan & pembayaran sesuai skenario (user 1–7 aktif, 8–9 berakhir, 9 punya `dibatalkan`+`gagal`, 10 tanpa langganan) | LULUS |
| MySQL | `06_optimasi.sql` berakhir dengan FK `fk_langganan_user` dan index `idx_langganan_user_status`, `idx_pembayaran_tgl` terpasang kembali | LULUS |
| Procedure | `CALL sp_perpanjang_langganan(1,3,'e-wallet',TRUE)` → `ERROR 1644 (45000): User masih memiliki langganan aktif` | LULUS |
| Procedure | `(8,2,'transfer',TRUE)` → langganan baru `aktif`, pembayaran `berhasil` 120.000 | LULUS |
| Procedure | `(9,1,'transfer',FALSE)` → langganan `dibatalkan`, pembayaran `gagal`, 0 pembayaran `pending` tersisa (bukti SAVEPOINT) | LULUS |
| Transaksi | `05_transaksi.sql` bagian 1–2 jalan; demo 2 sesi: `READ UNCOMMITTED` membaca harga 999999 (dirty read), `READ COMMITTED` tetap 120000 | LULUS |
| DCL | `analis_streaming`: `SELECT * FROM users` → `ERROR 1142 ... SELECT command denied`; `SELECT FROM v_langganan_aktif` berhasil. `app_streaming`: `DELETE FROM pembayaran` → `ERROR 1142 ... DELETE command denied`; DELETE pada `users`/`film` diizinkan | LULUS |
| MongoDB | `insert_data.js` (60 / 25 / 50 dokumen), `query.js`, `user.js` tanpa error | LULUS |
| MongoDB | Top film 3 (9 sesi) > 7 (8) > 1 (7); sesi ≤30 hari hanya user 1–5; rating rata-rata film 3/7/1 = 4,6 / 4,5 / 4,5; 7 ulasan punya `balasan`, 8 punya `disukai_oleh`; setiap user ≥2 login | LULUS |
| MongoDB | Validator menolak `user_id: 1.5` (bukan int) dan `rating: 9` | LULUS |
| MongoDB | `explain`: sebelum index `COLLSCAN`, sesudah index `IXSCAN(idx_user_mulai)` | LULUS |
| MongoDB | `query.js` bagian DELETE: 3 log sementara → `deleteOne` 1 → `deleteMany` 2 → sisa 0; UPDATE dikembalikan dengan `$pull` | LULUS |
| Aplikasi | Menu 1–7 sesuai hasil yang diharapkan (rincian di bawah) | LULUS |
| Aplikasi | Kelola data: tambah/ubah/hapus users, film, ulasan; hapus riwayat (rincian di bagian 3) | LULUS |

## 2. Hasil per menu aplikasi

### Menu 1: Riwayat tontonan (input user_id 3)
User: Citra Lestari (user_id 3). Nama dari MySQL, sesi dari MongoDB, judul film dari MySQL.

| Tanggal | Judul Film | Durasi (menit) | Tamat | Perangkat |
|---|---|---|---|---|
| 17-11-2026 19:58 | Kampung Hantu Tertawa | 58 | Tidak | HP (iOS) |
| 17-11-2026 19:01 | Misteri Kereta Malam | 55 | Tidak | Laptop (macOS) |
| 14-11-2026 21:46 | Petualangan Si Kancil Digital | 23 | Tidak | HP (iOS) |
| 13-11-2026 19:55 | Ekspedisi Mars Pertama | 104 | Tidak | HP (iOS) |
| 13-11-2026 18:25 | Misteri Kereta Malam | 119 | Ya | HP (iOS) |
| 13-11-2026 17:09 | Robot Penjaga Sawah | 80 | Ya | HP (iOS) |
| 12-11-2026 20:20 | Bayang di Ujung Senja | 111 | Ya | HP (iOS) |

### Menu 2: Film terpopuler, semua genre, top 5 (diharapkan 3, 7, 1)

| # | film_id | Judul | Genre | Jumlah Sesi | Rata-rata Rating | Jumlah Ulasan |
|---|---|---|---|---|---|---|
| 1 | 3 | Gerbang Bintang Nusantara | Aksi, Sci-Fi | 9 | 4.6 | 5 |
| 2 | 7 | Misteri Kereta Malam | Drama, Horor | 8 | 4.5 | 4 |
| 3 | 1 | Bayang di Ujung Senja | Drama | 7 | 4.5 | 4 |
| 4 | 2 | Pasukan Garuda Merah | Aksi, Drama | 3 | 3 | 1 |
| 5 | 4 | Tawa di Warung Kopi | Komedi | 3 | 2 | 1 |

Hasil: **sesuai** (3 > 7 > 1).

### Menu 3: Aktif tapi tidak menonton, periode 30 hari (diharapkan user 6 dan 7)
Pelanggan aktif (MySQL): 7 user; menonton 30 hari terakhir (MongoDB): 5 user; selisih: 2 user.

| user_id | Nama | Paket | Berakhir | Sisa Hari |
|---|---|---|---|---|
| 6 | Fitri Handayani | Basic | 23-12-2026 | 22 |
| 7 | Gilang Ramadhan | Standard | 19-12-2026 | 18 |

Hasil: **sesuai**.

### Menu 4: Pendapatan vs jam tonton per paket

| Paket | Transaksi | Pendapatan | User Aktif | Total Jam Tonton | Rupiah per Jam |
|---|---|---|---|---|---|
| Basic | 5 | Rp 274.500 | 2 | 15.4 | Rp 17.815 |
| Standard | 5 | Rp 600.000 | 3 | 29.9 | Rp 20.056 |
| Premium | 2 | Rp 372.000 | 2 | 35.0 | Rp 10.616 |

Pendapatan cocok dengan `SELECT * FROM v_pendapatan_per_paket`.

### Menu 5: Riwayat login + status langganan

| user_id | Nama | Status Langganan | Paket | Berakhir | Sisa Hari (fn_sisa_hari) | Login terakhir (MongoDB) |
|---|---|---|---|---|---|---|
| 1 | Andi Pratama | aktif | Premium | 21-12-2026 | 20 | 3 login (Smart TV / iPhone) |
| 10 | Joko Susilo | belum pernah berlangganan | - | - | 0 | 2 login (Android) |

### Menu 6: Tonton film

| Input | Hasil |
|---|---|
| user 10, film 1 | `DITOLAK: user_id 10 tidak memiliki langganan aktif (fn_sisa_hari = 0)` |
| user 1, film 2 | Diterima (sisa 20 hari). Dokumen baru di `riwayat_tontonan` (user_id 1, film_id 2 "Pasukan Garuda Merah", durasi acak ≤ 128 menit, perangkat Laptop/Windows, events play→stop) + log `tonton` di `log_aktivitas`. Semua field angka bertipe int (lolos validator). |
| user 2, film 4 (95 menit), ditonton sampai habis | `durasi_tonton_detik` 5700, `tamat: true` |
| user 2, film 4, ditonton sebagian | durasi acak 20–89% (mis. 4178 detik), `tamat: false` |

### Menu 7: Perpanjang langganan (transaksi + kompensasi)

| Input (user, paket, metode, bayar berhasil, simulasi Mongo gagal) | Hasil MySQL | Hasil MongoDB |
|---|---|---|
| 1, 3, e-wallet, y, n | `DITOLAK oleh procedure: User masih memiliki langganan aktif`, transaksi di-ROLLBACK | tidak ada log |
| 8, 2, transfer, y, n | langganan baru `aktif` (Standard, 30 hari), pembayaran `berhasil` Rp 120.000 | log `perpanjang_langganan` (status_langganan `aktif`) |
| 9, 1, transfer, n, n | langganan baru `dibatalkan`, pembayaran `gagal` Rp 54.900 (pembayaran `pending` dibatalkan oleh `ROLLBACK TO SAVEPOINT`) | log `perpanjang_langganan` (status_langganan `dibatalkan`) |
| 10, 1, e-wallet, y, **y** | procedure COMMIT (langganan `aktif`, bayar `berhasil`), lalu MongoDB gagal → **KOMPENSASI**: langganan diubah jadi `dibatalkan` | tidak ada log (sengaja gagal) |

Setelah kompensasi, user 8 (baru aktif) bisa menonton lewat menu 6, sedangkan user 10 tetap tidak punya langganan aktif.

Catatan desain: pada kompensasi, baris pembayaran tetap `berhasil` (jejak audit uang masuk); di laporan dapat dijelaskan sebagai kandidat pengembalian dana (refund).

### Pilihan query
| Pilihan | Hasil |
|---|---|
| Film terpopuler, genre Horor, top 3 | 7 (Misteri Kereta Malam), 5, 10 |
| Aktif tidak menonton, periode 7 hari | user 3, 6, 7 |
| Pendapatan, periode 7 hari | jam tonton Basic/Standard/Premium = 0,0 / 9,2 / 21,1 (seluruh riwayat: 15,4 / 29,9 / 35,0) |
| Periode di luar 1–365 (lewat URL) | ditolak: `Nilai pilihan harus 1-365.` |

## 3. Kelola data (CRUD dari GUI)

| Aksi | Hasil |
|---|---|
| Tambah user (nama, email, password, tgl lahir) | `INSERT INTO users` berhasil, password tersimpan sebagai hash |
| Tambah user dengan email yang sudah dipakai | ditolak: `Duplicate entry ... uq_users_email` |
| Ubah user | `UPDATE users` berhasil |
| Hapus user 1 (punya langganan) | ditolak FOREIGN KEY (ON DELETE RESTRICT), MongoDB tidak disentuh |
| Hapus user baru | terhapus dari MySQL, `deleteMany` di 3 collection MongoDB |
| Tambah film + 2 genre | satu TRANSACTION: `INSERT film` + `INSERT film_genre` |
| Ubah film (judul, genre) | `UPDATE film`, `film_genre` diganti dalam transaksi yang sama |
| Hapus film 3 | `film_genre` ikut terhapus (CASCADE), 5 ulasan dihapus dari MongoDB, 10 riwayat tontonan tetap ada dan tampil sebagai "Gerbang Bintang Nusantara (film dihapus)" dari snapshot judul |
| Tambah ulasan (user & film dicek di MySQL) | `insertOne` ke `ulasan_film`; ulasan kedua untuk pasangan user-film yang sama ditolak |
| Ulasan dengan rating 9 | ditolak (rating harus 1–5) |
| Ubah / hapus ulasan | `updateOne $set` / `deleteOne` |
| Hapus sesi riwayat tontonan | `deleteOne` pada `riwayat_tontonan` |

## 4. Pemulihan data
Setelah uji, data dikembalikan ke skenario awal dengan menjalankan ulang `sql/01_ddl.sql` → `02_objek.sql` → `03_dml.sql` → `04_dcl.sql` → `06_optimasi.sql` dan `mongodb/insert_data.js`. Database MongoDB lain (`Toko`) tidak disentuh.
