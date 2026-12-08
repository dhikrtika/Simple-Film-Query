# Pengelolaan Data Langganan dan Riwayat Tontonan pada Platform Streaming Film Menggunakan MySQL dan MongoDB

Proyek mata kuliah Basis Data Lanjut (BDL). Satu kasus (platform streaming film) memakai dua jenis database:

- **MySQL/MariaDB**: data terstruktur yang saling berelasi dan menyangkut uang (user, paket, langganan, pembayaran, film, genre).
- **MongoDB**: data yang jumlahnya banyak, terus bertambah, dan bentuknya fleksibel (riwayat tontonan, ulasan, log aktivitas).

Aplikasi GUI sederhana berbasis browser (Node.js + Express + HTML) punya dua bagian:

- **Query gabungan**: satu halaman dengan 7 query yang bisa dipilih (beserta pilihan seperti user, genre, periode, jumlah data). Tiap query menjelaskan data apa yang diambil dari MySQL, dari MongoDB, dan cara keduanya digabung.
- **Kelola data**: tambah, ubah, dan hapus data users, film (+ genre), ulasan film, dan riwayat tontonan langsung dari browser.

Setiap aksi menampilkan hasil dan query MySQL/MongoDB yang dijalankan.

## Struktur folder

```
Project-Basdat/
├── README.md          ← gambaran proyek (file ini)
├── docs/
│   ├── RANCANGAN.md      ← rancangan tabel, collection, query gabungan, konsep BDL
│   └── HASIL_UJI.md      ← hasil uji SQL, MongoDB, dan setiap menu aplikasi
├── sql/               ← jalankan berurutan sesuai nomor
│   ├── 01_ddl.sql        ← CREATE DATABASE, tabel, constraint, index
│   ├── 02_objek.sql      ← view, function, procedure, trigger
│   ├── 03_dml.sql        ← INSERT data contoh + SELECT/UPDATE/DELETE
│   ├── 04_dcl.sql        ← CREATE USER, GRANT, REVOKE
│   ├── 05_transaksi.sql  ← COMMIT/ROLLBACK/SAVEPOINT, isolation level
│   └── 06_optimasi.sql   ← EXPLAIN sebelum vs sesudah index
├── mongodb/
│   ├── insert_data.js ← createCollection (+ validator) & insertMany ke 3 collection
│   ├── query.js       ← contoh find, update, delete, aggregate, explain
│   └── user.js        ← user MongoDB app_streaming
├── app/
│   ├── server.js      ← server Node.js: 7 query gabungan + endpoint kelola data
│   ├── public/index.html ← halaman GUI (menu, form tambah/ubah, tombol hapus)
│   ├── package.json   ← daftar library (express, mysql2, mongodb)
│   └── .env.example   ← contoh konfigurasi koneksi (salin menjadi .env)
├── erd/
│   ├── erd.drawio     ← ERD MySQL + struktur MongoDB (buka di app.diagrams.net)
│   └── erd.md         ← ERD versi Mermaid + penjelasan relasi
└── laporan/
    └── laporan.docx
```

## Yang dikumpulkan

1. File SQL (`sql/`)
2. File MongoDB (`mongodb/`)
3. Aplikasi kecil (`app/`)
4. Laporan (`laporan/`)

## Cara menjalankan

Prasyarat: MySQL 8 (contoh path `/usr/local/mysql/bin`), MongoDB + `mongosh` berjalan di `localhost:27017`, Node.js 21.7+.

1. MySQL (sebagai root), berurutan:
   ```
   for f in 01_ddl 02_objek 03_dml 04_dcl 06_optimasi; do
     /usr/local/mysql/bin/mysql -uroot -p < sql/$f.sql
   done
   ```
   `sql/05_transaksi.sql` dijalankan manual (bagian 3–4 butuh dua terminal MySQL).
2. MongoDB:
   ```
   mongosh mongodb/insert_data.js
   mongosh mongodb/query.js      # contoh query + explain
   mongosh mongodb/user.js       # opsional: user app_streaming
   ```
3. Aplikasi:
   ```
   cd app
   [ -f .env ] || cp .env.example .env   # hanya jika .env belum ada
   npm install                            # sekali saja
   npm start
   ```
   Lalu buka **http://localhost:3000** di browser. Pastikan `mongod` sudah menyala (lampu MongoDB di pojok kanan atas harus hijau).
4. Untuk mengembalikan data awal setelah mencoba aplikasi, ulangi langkah 1 dan `mongosh mongodb/insert_data.js`.

Rancangan lengkap: [`docs/RANCANGAN.md`](docs/RANCANGAN.md) · Hasil uji: [`docs/HASIL_UJI.md`](docs/HASIL_UJI.md).
