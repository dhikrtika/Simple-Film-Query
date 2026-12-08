# Rancangan Basis Data

## 1. Polyglot persistence: data apa, disimpan di mana, dan mengapa

*Polyglot persistence* berarti memakai lebih dari satu jenis database dalam satu aplikasi, masing-masing untuk data yang paling cocok dengannya. Di proyek ini:

- **MySQL (relasional)**: tabel, primary key, foreign key, JOIN, constraint, dan transaksi ACID. Cocok untuk data yang saling terkait secara ketat.
- **MongoDB (dokumen)**: dokumen BSON dengan object dan array, struktur atribut fleksibel, desain mengikuti pola akses. Cocok untuk data yang bentuknya beragam dan terus bertambah.

Keduanya sebenarnya bisa melakukan banyak hal (MongoDB juga mendukung transaksi). Pemilihan di sini soal **kecocokan**, bukan larangan.

### 1.1 Empat kriteria pemilihan

Data tidak dipilih dari namanya saja, tetapi dari empat pertanyaan berikut:

| Kriteria | Pertanyaan | Data di MySQL | Data di MongoDB |
|---|---|---|---|
| **Struktur** | Atributnya stabil atau bervariasi? | Kolom `users`, `paket_langganan`, `langganan`, `pembayaran`, `film` selalu sama untuk setiap baris | `log_aktivitas.detail` berbeda per aktivitas (`cari` → `kata_kunci`; `ganti_paket` → `dari`/`ke`; `tonton` → `film_id`/`judul`). `riwayat_tontonan` punya `events[]` yang panjangnya beda-beda |
| **Relasi** | Banyak foreign key dan aturan integritas? | `langganan` → `users` & `paket_langganan`; `pembayaran` → `langganan`; `film_genre` → `film` & `genre`. Dijaga FK, UNIQUE, CHECK, ENUM | Hampir tidak ada relasi antar-dokumen; acuan ke MySQL hanya `user_id` dan `film_id` |
| **Operasi** | Perlu transaksi lintas entitas? | Perpanjang langganan mengubah `langganan` dan `pembayaran` sekaligus secara atomik (`sp_perpanjang_langganan`: TRANSACTION, FOR UPDATE, SAVEPOINT) | Satu sesi tonton, satu ulasan, atau satu log ditulis sebagai satu dokumen (`insertOne`), tidak perlu transaksi |
| **Akses** | Dibaca bersama atau dianalisis dengan JOIN? | Laporan pendapatan & langganan aktif butuh JOIN + agregasi antartabel (`v_pendapatan_per_paket`, `v_langganan_aktif`) | Satu sesi beserta perangkat & event-nya dibaca sekaligus dalam satu dokumen; ulasan dibaca bersama `balasan[]`; analisis lewat aggregation pipeline (`$group`, `$sort`) |

### 1.2 Pemilik data (*data ownership*)

Setiap data punya **satu pemilik utama** (sumber kebenaran). Database lain hanya menyimpan acuan ID atau salinan (*snapshot*) untuk keperluan tampilan.

| Data | Pemilik utama | Di database lain |
|---|---|---|
| Akun user (nama, email, password) | MySQL `users` | MongoDB hanya menyimpan `user_id` |
| Film & genre | MySQL `film`, `genre`, `film_genre` | MongoDB menyimpan `film_id` + snapshot `judul` di `riwayat_tontonan` |
| Paket & harga paket saat ini | MySQL `paket_langganan.harga` | — |
| Harga yang dibayar | MySQL `pembayaran.jumlah` (snapshot harga saat bayar) | — |
| Status langganan | MySQL `langganan.status` | `log_aktivitas` mencatat kejadiannya saja |
| Sesi menonton | MongoDB `riwayat_tontonan` | — |
| Ulasan, balasan, like | MongoDB `ulasan_film` | — |
| Log aktivitas | MongoDB `log_aktivitas` | — |

**Penghubung:** `user_id` dan `film_id` milik MySQL disimpan di setiap dokumen MongoDB. Backend (`app/server.js`) menggabungkan data lewat ID ini dengan pola: ambil ID dari database A → cari di database B memakai `WHERE ... IN` / `$in` → gabungkan di aplikasi.

### 1.3 Konsistensi lintas database

Tidak ada foreign key otomatis antara MySQL dan MongoDB, jadi integritasnya dijaga oleh aplikasi:

| Masalah | Penanganan |
|---|---|
| Ulasan untuk user/film yang tidak ada | Sebelum `insertOne`, aplikasi mengecek user dan film di MySQL |
| User dihapus | Hanya bisa jika tidak punya langganan (FK RESTRICT); setelah itu dokumen MongoDB milik user ikut dihapus |
| Film dihapus | Ulasannya dihapus, tetapi **riwayat tontonan tetap disimpan** sebagai data historis. Judul tetap terbaca dari snapshot `judul` dan ditandai "(film dihapus)" |
| Harga paket berubah | Pembayaran lama tidak ikut berubah karena `pembayaran.jumlah` adalah snapshot harga saat transaksi |
| MySQL sudah COMMIT tetapi MongoDB gagal | *Compensating transaction*: langganan yang baru dibuat diubah menjadi `dibatalkan` (menu 7) |
| Referensi hilang saat ditampilkan | Aplikasi menampilkan penanda (`(film dihapus)`, `(tidak ada di MySQL)`), tidak error |

### 1.4 Mengapa tidak cukup MySQL saja?

Polyglot persistence bukan kewajiban; satu database cukup jika strukturnya stabil dan bebannya wajar. Di kasus streaming, MongoDB memberi manfaat nyata:

1. **Volume dan pertumbuhan.** Setiap kali user menonton, mencari, atau login, tercatat satu sesi atau log. Data ini tumbuh jauh lebih cepat daripada data akun dan pembayaran, dan hanya ditambah (*append*), hampir tidak pernah diubah.
2. **Bentuk bervariasi.** Isi `detail` log berbeda tiap jenis aktivitas. Di MySQL ini butuh banyak kolom kosong atau tabel terpisah per jenis aktivitas.
3. **Data bersarang.** `events[]` dalam satu sesi dan `balasan[]` dalam satu ulasan dibaca sekaligus. Di MySQL ini harus dipecah ke tabel anak dan di-JOIN setiap kali dibaca.
4. **Pemisahan beban.** Analisis tontonan (aggregation) tidak membebani database transaksi pembayaran.

Sebaliknya, data uang dan langganan tetap di MySQL karena butuh FK, constraint, dan transaksi ACID. Biaya yang diterima: penggabungan data dan konsistensi lintas database harus ditangani di aplikasi (bagian 1.3).

---

## 2. MySQL / MariaDB: database `streaming_db`

### Relasi (untuk ERD)

```
users 1 ──< N langganan N >── 1 paket_langganan
                 │
                 1
                 │
                 ^
                 N
            pembayaran

film N >──< N genre       (lewat tabel penghubung film_genre)
```

- 1 user bisa punya banyak langganan (riwayat perpanjangan).
- 1 paket dipakai banyak langganan.
- 1 langganan bisa punya banyak pembayaran (misalnya gagal lalu dibayar ulang).
- 1 film punya banyak genre, 1 genre punya banyak film (many-to-many).

### Tabel

**users**
| Kolom | Tipe | Keterangan |
|---|---|---|
| user_id | INT AUTO_INCREMENT | PK |
| nama | VARCHAR(100) | NOT NULL |
| email | VARCHAR(100) | UNIQUE, NOT NULL |
| password_hash | VARCHAR(255) | NOT NULL |
| tgl_lahir | DATE | |
| tgl_daftar | DATETIME | DEFAULT CURRENT_TIMESTAMP |

**paket_langganan**
| Kolom | Tipe | Keterangan |
|---|---|---|
| paket_id | INT AUTO_INCREMENT | PK |
| nama_paket | VARCHAR(50) | Basic / Standard / Premium |
| harga | DECIMAL(10,2) | per periode |
| durasi_hari | INT | misal 30 |
| kualitas_maks | VARCHAR(10) | 480p / 1080p / 4K |
| maks_perangkat | INT | |

**langganan**
| Kolom | Tipe | Keterangan |
|---|---|---|
| langganan_id | INT AUTO_INCREMENT | PK |
| user_id | INT | FK → users |
| paket_id | INT | FK → paket_langganan |
| tgl_mulai | DATE | |
| tgl_berakhir | DATE | |
| status | ENUM('menunggu','aktif','berakhir','dibatalkan') | `menunggu` = belum dibayar |

**pembayaran**
| Kolom | Tipe | Keterangan |
|---|---|---|
| pembayaran_id | INT AUTO_INCREMENT | PK |
| langganan_id | INT | FK → langganan |
| jumlah | DECIMAL(10,2) | |
| metode | ENUM('transfer','e-wallet','kartu_kredit') | |
| tgl_bayar | DATETIME | |
| status | ENUM('berhasil','gagal','pending') | |

**film**
| Kolom | Tipe | Keterangan |
|---|---|---|
| film_id | INT AUTO_INCREMENT | PK |
| judul | VARCHAR(150) | NOT NULL |
| tahun_rilis | YEAR | |
| durasi_menit | INT | |
| rating_usia | VARCHAR(5) | SU / 13+ / 17+ / 21+ |
| sinopsis | TEXT | |

**genre**
| Kolom | Tipe | Keterangan |
|---|---|---|
| genre_id | INT AUTO_INCREMENT | PK |
| nama_genre | VARCHAR(50) | UNIQUE |

**film_genre** (tabel penghubung)
| Kolom | Tipe | Keterangan |
|---|---|---|
| film_id | INT | PK, FK → film |
| genre_id | INT | PK, FK → genre |

**Jumlah data contoh (DML):** 10 users, 3 paket, ±12 langganan, ±15 pembayaran, 15 film, 6 genre.

---

## 3. MongoDB: database `streaming_log`

### Collection `riwayat_tontonan`
Satu dokumen = satu sesi menonton. Array `events` menunjukkan kelebihan dokumen bersarang. Field `judul` adalah *snapshot* judul film saat ditonton, supaya riwayat tetap terbaca walaupun film dihapus dari MySQL.
```json
{
  "user_id": 3,
  "film_id": 7,
  "judul": "Misteri Kereta Malam",
  "mulai": ISODate("2026-11-20T19:00:00Z"),
  "selesai": ISODate("2026-11-20T20:35:00Z"),
  "posisi_terakhir_detik": 5700,
  "durasi_tonton_detik": 5400,
  "tamat": true,
  "perangkat": { "jenis": "Smart TV", "os": "Android TV" },
  "events": [
    { "aksi": "play",  "detik": 0,    "waktu": ISODate("2026-11-20T19:00:00Z") },
    { "aksi": "pause", "detik": 2400, "waktu": ISODate("2026-11-20T19:40:00Z") },
    { "aksi": "play",  "detik": 2400, "waktu": ISODate("2026-11-20T19:45:00Z") }
  ]
}
```

### Collection `ulasan_film`
```json
{
  "film_id": 7,
  "user_id": 3,
  "rating": 5,
  "komentar": "Plot twist-nya keren!",
  "tanggal": ISODate("2026-11-21T08:00:00Z"),
  "disukai_oleh": [1, 4, 8],
  "balasan": [
    { "user_id": 4, "isi": "Setuju banget", "tanggal": ISODate("2026-11-21T09:00:00Z") }
  ]
}
```

### Collection `log_aktivitas`
Isi field `detail` berbeda per jenis aktivitas. Ini alasan kuat memakai MongoDB.
```json
{ "user_id": 3, "aktivitas": "login",  "waktu": ISODate("..."), "perangkat": "iPhone", "ip": "10.0.0.5" }
{ "user_id": 3, "aktivitas": "cari",   "waktu": ISODate("..."), "detail": { "kata_kunci": "horor korea" } }
{ "user_id": 3, "aktivitas": "ganti_paket", "waktu": ISODate("..."), "detail": { "dari": "Basic", "ke": "Premium" } }
```

**Index:** `riwayat_tontonan {user_id:1, mulai:-1}`, `riwayat_tontonan {film_id:1}`, `ulasan_film {film_id:1}`, `log_aktivitas {user_id:1, waktu:-1}`.

**Jumlah data contoh:** ±60 riwayat tontonan, ±25 ulasan, ±50 log.

---

## 4. Query gabungan (menu aplikasi)

Di GUI, ketujuh query ada di satu halaman "Query gabungan": pengguna memilih query dari dropdown, mengatur pilihannya, lalu menjalankannya.

| No | Query (pilihan) | Dari MySQL | Dari MongoDB |
|---|---|---|---|
| 1 | Riwayat tontonan seorang user (user, jumlah sesi) | nama user, judul film | sesi tonton, durasi, perangkat |
| 2 | Film paling banyak ditonton (genre, top 3/5/10) | judul, genre; film_id per genre jika genre dipilih | jumlah sesi (aggregate) + rata-rata rating |
| 3 | User berlangganan aktif tapi tidak menonton (periode 7/14/30/60 hari) | user dengan status `aktif` | user_id yang punya sesi dalam periode |
| 4 | Pendapatan vs jam tonton per paket (periode jam tonton) | total pembayaran berhasil per paket | total durasi tonton per user → dijumlah per paket |
| 5 | Riwayat login + status langganan user (user, jumlah login) | status & paket langganan | log aktivitas `login` |

Pola umumnya sama: ambil data dari database A → ambil daftar ID → query ke database B dengan `$in` / `WHERE ... IN` → gabungkan di server Node.js → tampilkan sebagai tabel di halaman GUI.

---

## 5. Penerapan konsep Basis Data Lanjut

Disepakati 2026-12-01: konsep **1–5** diterapkan nyata di file SQL/MongoDB/aplikasi. Konsep NoSQL cukup dijelaskan sebatas alasan pembagian data (bagian 1).

### Konsep 1: Perancangan lanjutan
| Penerapan | Lokasi |
|---|---|
| Contoh tabel belum normal (satu tabel "transaksi langganan" berisi semua data) → diurai ke 1NF, 2NF, 3NF sampai menjadi 7 tabel final | Laporan |
| ERD dengan relasi 1:N dan M:N (`film` ↔ `genre` lewat `film_genre`) | `erd/erd.png` |

### Konsep 2: Objek database & pemrograman SQL
| Objek | Nama | Fungsi |
|---|---|---|
| View | `v_langganan_aktif` | user + paket + tanggal berakhir, hanya yang `aktif` |
| View | `v_pendapatan_per_paket` | total pembayaran `berhasil` per paket |
| Stored function | `fn_sisa_hari(p_user_id)` | sisa hari langganan aktif user (0 jika tidak aktif) |
| Stored procedure | `sp_perpanjang_langganan(p_user_id, p_paket_id, p_metode, p_bayar_berhasil)` | buat langganan + pembayaran (pakai transaction, lihat konsep 3). `p_bayar_berhasil` (BOOLEAN) untuk simulasi pembayaran sukses/gagal |
| Trigger | `trg_set_tgl_berakhir` (BEFORE INSERT `langganan`) | isi `tgl_berakhir` = `tgl_mulai` + `durasi_hari` paket |
| Trigger | `trg_pembayaran_berhasil` (AFTER UPDATE `pembayaran`) | jika status berubah ke `berhasil` → langganan jadi `aktif` |

### Konsep 3: Transaksi & konkurensi
| Penerapan | Lokasi |
|---|---|
| `START TRANSACTION` … `COMMIT`, dan `ROLLBACK` otomatis lewat `DECLARE EXIT HANDLER FOR SQLEXCEPTION` | `sp_perpanjang_langganan` |
| `SAVEPOINT`: jika pembayaran gagal, rollback ke savepoint (langganan tetap tercatat `dibatalkan`) | `sp_perpanjang_langganan` |
| Locking `SELECT ... FOR UPDATE` pada langganan user, untuk mencegah dua langganan aktif bersamaan | `sp_perpanjang_langganan` |
| Demo isolation level: dua sesi MySQL, bandingkan `READ UNCOMMITTED` (dirty read terjadi) vs `READ COMMITTED` (tidak terjadi) | `sql/05_transaksi.sql` + screenshot laporan |
| Konsistensi antar-database (*compensating transaction*): menu 7 aplikasi. Panggil `sp_perpanjang_langganan` (MySQL commit), lalu catat log ke MongoDB; jika MongoDB gagal → langganan dibatalkan lewat UPDATE kompensasi. Dijelaskan di laporan: transaction biasa tidak bisa mencakup dua database berbeda | `app/server.js` |

### Konsep 4: Keamanan (DCL)
| User | Hak akses | Dipakai oleh |
|---|---|---|
| `admin_streaming` | ALL PRIVILEGES pada `streaming_db` | pengelola database |
| `app_streaming` | SELECT, INSERT, UPDATE, EXECUTE; DELETE hanya pada `users`, `film`, `film_genre` (langganan & pembayaran tidak bisa dihapus) | aplikasi (server.js) |
| `analis_streaming` | SELECT hanya pada 2 view | tim laporan/analisis |

Ditambah contoh `REVOKE`, dan bukti akses ditolak (aplikasi menghapus pembayaran → `ERROR 1142`). MongoDB: user `app_streaming` dengan role `readWrite` pada `streaming_log`.

### Konsep 5: Optimasi query
| Penerapan | Lokasi |
|---|---|
| Index MySQL: `langganan(user_id, status)`, `pembayaran(tgl_bayar)` | `sql/01_ddl.sql` |
| `EXPLAIN` sebelum vs sesudah index (lihat kolom `type` & `rows`) | `sql/06_optimasi.sql` + screenshot laporan |
| Index MongoDB (lihat bagian 3) + `explain("executionStats")` sebelum vs sesudah (`COLLSCAN` → `IXSCAN`) | `mongodb/query.js` + screenshot laporan |

### Tambahan MongoDB (tetap dipakai)
Schema validation (`$jsonSchema`: `user_id`, `film_id` wajib; `rating` 1–5) dan aggregation pipeline (`$match`, `$group`, `$sort`, `$unwind`).

### Tambahan aplikasi
- **Menu 6 (Tonton film):** cek langganan aktif via `fn_sisa_hari` di MySQL. Jika aktif → catat sesi ke `riwayat_tontonan` MongoDB. Jika tidak → ditolak.
- **Menu 7 (Perpanjang langganan):** `CALL sp_perpanjang_langganan` di MySQL → catat `log_aktivitas` (`perpanjang_langganan`) di MongoDB → kompensasi jika MongoDB gagal (konsep 3).
- **Kelola data (CRUD dari GUI):**

| Halaman | MySQL | MongoDB |
|---|---|---|
| Users | INSERT (password di-hash scrypt), UPDATE, DELETE; hapus ditolak FK RESTRICT jika user punya langganan | jika user terhapus: `deleteMany` riwayat, ulasan, log milik user |
| Film | INSERT/UPDATE `film` + `film_genre` dalam satu TRANSACTION; DELETE (film_genre ikut via CASCADE) | jika film terhapus: `deleteMany` ulasan film; riwayat tontonan tetap disimpan (data historis, judul sebagai snapshot) |
| Ulasan film | cek user & film ada, ambil nama/judul | `insertOne`, `updateOne $set`, `deleteOne` (validator menolak rating di luar 1–5) |
| Riwayat tontonan | ambil judul film | `find` per user, `deleteOne` |

---

## 6. Teknologi

- MySQL 8 atau MariaDB (via Homebrew atau XAMPP)
- MongoDB Community 7+ dan `mongosh`, dengan MongoDB Compass untuk melihat data
- Node.js 21.7+, dengan `express`, `mysql2`, `mongodb` (GUI: satu file HTML tanpa framework)
- draw.io untuk ERD
