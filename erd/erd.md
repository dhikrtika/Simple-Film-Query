<!--
  Proyek   : Final Project Basis Data Lanjut - Platform Streaming Film (MySQL + MongoDB)
  File     : erd/erd.md
  Fungsi   : ERD MySQL streaming_db versi Mermaid, tabel kardinalitas + penjelasan relasi,
             dan diagram arsitektur aplikasi (Node.js -> MySQL & MongoDB).
  Urutan   : Dokumen pendamping erd/erd.drawio dan erd/erd.png. Tidak perlu dijalankan.
-->

# ERD Platform Streaming Film

- `erd/erd.png`: gambar diagram Mermaid pada bagian 1 di bawah; gambar yang sama dipakai sebagai
  Gambar 3.1 di laporan.
- `erd/erd.drawio`: versi draw.io (buka di app.diagrams.net), berisi halaman **ERD MySQL** dan
  **Struktur MongoDB**.

## 1. ERD MySQL (`streaming_db`)

```mermaid
erDiagram
    users ||--o{ langganan : "memiliki"
    paket_langganan ||--o{ langganan : "dipakai oleh"
    langganan ||--|{ pembayaran : "dibayar lewat"
    film ||--|{ film_genre : "dikelompokkan dalam"
    genre ||--o{ film_genre : "mengelompokkan"

    users {
        INT user_id PK "AUTO_INCREMENT"
        VARCHAR(100) nama "NOT NULL"
        VARCHAR(100) email UK "NOT NULL"
        VARCHAR(255) password_hash "NOT NULL"
        DATE tgl_lahir
        DATETIME tgl_daftar "DEFAULT CURRENT_TIMESTAMP"
    }
    paket_langganan {
        INT paket_id PK "AUTO_INCREMENT"
        VARCHAR(50) nama_paket "Basic / Standard / Premium"
        DECIMAL(10_2) harga "per periode"
        INT durasi_hari
        VARCHAR(10) kualitas_maks "480p / 1080p / 4K"
        INT maks_perangkat
    }
    langganan {
        INT langganan_id PK "AUTO_INCREMENT"
        INT user_id FK "-> users"
        INT paket_id FK "-> paket_langganan"
        DATE tgl_mulai
        DATE tgl_berakhir
        ENUM status "menunggu, aktif, berakhir, dibatalkan"
    }
    pembayaran {
        INT pembayaran_id PK "AUTO_INCREMENT"
        INT langganan_id FK "-> langganan"
        DECIMAL(10_2) jumlah
        ENUM metode "transfer, e-wallet, kartu_kredit"
        DATETIME tgl_bayar
        ENUM status "berhasil, gagal, pending"
    }
    film {
        INT film_id PK "AUTO_INCREMENT"
        VARCHAR(150) judul "NOT NULL"
        YEAR tahun_rilis
        INT durasi_menit
        VARCHAR(5) rating_usia "SU / 13+ / 17+ / 21+"
        TEXT sinopsis
    }
    genre {
        INT genre_id PK "AUTO_INCREMENT"
        VARCHAR(50) nama_genre UK
    }
    film_genre {
        INT film_id PK, FK "-> film"
        INT genre_id PK, FK "-> genre"
    }
```

> Catatan penulisan: Mermaid tidak mengizinkan koma di dalam nama tipe, sehingga `DECIMAL(10,2)`
> ditulis `DECIMAL(10_2)`. Tipe sebenarnya tetap `DECIMAL(10,2)`. Tipe `ENUM` ditulis tanpa daftar
> nilai; daftar nilainya ada di komentar kolom.

## 2. Tabel kardinalitas

| No | Relasi | Kardinalitas | Partisipasi | Diwujudkan oleh | ON DELETE |
|---|---|---|---|---|---|
| 1 | `users` — `langganan` | 1 : N | user boleh belum punya langganan (0..N); langganan wajib punya 1 user | FK `langganan.user_id` → `users.user_id` | RESTRICT |
| 2 | `paket_langganan` — `langganan` | 1 : N | paket boleh belum dipakai (0..N); langganan wajib punya 1 paket | FK `langganan.paket_id` → `paket_langganan.paket_id` | RESTRICT |
| 3 | `langganan` — `pembayaran` | 1 : N | setiap langganan punya ≥1 pembayaran (1..N); pembayaran wajib milik 1 langganan | FK `pembayaran.langganan_id` → `langganan.langganan_id` | RESTRICT |
| 4 | `film` — `film_genre` | 1 : N | setiap film punya 1–3 genre (1..N) | FK `film_genre.film_id` → `film.film_id` | CASCADE |
| 5 | `genre` — `film_genre` | 1 : N | genre boleh belum dipakai film mana pun (0..N) | FK `film_genre.genre_id` → `genre.genre_id` | CASCADE |
| — | `film` — `genre` | **M : N** | hasil gabungan relasi 4 dan 5 | tabel penghubung `film_genre` (PK komposit `film_id, genre_id`) | — |

Notasi crow's foot yang dipakai: `||` = tepat satu (wajib), `o{` = nol atau banyak, `|{` = satu atau banyak.
Semua FK juga memakai `ON UPDATE CASCADE`. RESTRICT menjaga catatan uang dan riwayat langganan agar
tidak terhapus; CASCADE dipakai pada `film_genre` karena barisnya hanya bermakna jika film dan genrenya ada.

## 3. Penjelasan relasi (siap dikutip ke laporan)

1. **users – langganan (1:N).** Seorang pengguna dapat memiliki banyak langganan sepanjang waktu
   karena setiap perpanjangan dicatat sebagai baris langganan baru, sehingga riwayat langganan
   tetap tersimpan. Sebaliknya, setiap langganan hanya dimiliki oleh satu pengguna. Pengguna yang
   baru mendaftar boleh belum memiliki langganan sama sekali.
2. **paket_langganan – langganan (1:N).** Satu paket (Basic, Standard, Premium) dapat dipilih oleh
   banyak langganan, sedangkan setiap langganan hanya merujuk ke satu paket. Harga dan durasi
   disimpan di tabel paket agar tidak diulang di setiap langganan (bentuk 3NF); durasi paket juga
   dipakai trigger `trg_set_tgl_berakhir` untuk mengisi `tgl_berakhir`.
3. **langganan – pembayaran (1:N).** Satu langganan dapat memiliki lebih dari satu pembayaran,
   misalnya pembayaran pertama gagal lalu dibayar ulang. Setiap pembayaran hanya milik satu
   langganan. Status pembayaran `berhasil` memicu trigger `trg_pembayaran_berhasil` yang mengubah
   status langganan menjadi `aktif`.
4. **film – genre (M:N lewat film_genre).** Satu film dapat memiliki beberapa genre dan satu genre
   dapat dimiliki banyak film. Relasi banyak-ke-banyak ini tidak dapat disimpan langsung di salah
   satu tabel, sehingga dipecah menjadi dua relasi 1:N melalui tabel penghubung `film_genre`.
   Primary key `film_genre` adalah gabungan `(film_id, genre_id)` sehingga pasangan film-genre yang
   sama tidak dapat tercatat dua kali.

## 4. Hubungan lintas database (MySQL ↔ MongoDB)

MongoDB (`streaming_log`) tidak memiliki foreign key. Setiap dokumen hanya menyimpan nilai ID dari
MySQL sebagai **referensi**; penggabungan data dilakukan di aplikasi (server Node.js).
Akun MongoDB `app_streaming` (role `readWrite` pada `streaming_log`, dibuat oleh `mongodb/user.js`)
berlaku ketika `mongod` dijalankan dengan `--auth`; pada lingkungan uji lokal MongoDB berjalan tanpa autentikasi.

| Collection | Field referensi | Merujuk ke | Field bersarang |
|---|---|---|---|
| `riwayat_tontonan` | `user_id`, `film_id` (+ snapshot `judul`) | `users.user_id`, `film.film_id` | `perangkat{}` (jenis, os), `events[]` (aksi, detik, waktu) |
| `ulasan_film` | `user_id`, `film_id` | `users.user_id`, `film.film_id` | `disukai_oleh[]` (daftar user_id), `balasan[]` (user_id, isi, tanggal) |
| `log_aktivitas` | `user_id` | `users.user_id` | `detail{}` (isi berbeda per aktivitas, mis. `kata_kunci`, `dari`/`ke`) |

## 5. Arsitektur aplikasi

```mermaid
flowchart LR
    WEB["Peramban<br/>app/public/index.html"]
    APP["Server Node.js + Express<br/>app/server.js<br/>(mysql2, mongodb driver)"]
    WEB -- "HTTP + JSON (fetch)" --> APP

    subgraph MYSQL["MySQL — streaming_db (data terstruktur & transaksi ACID)"]
        direction TB
        M1["users, paket_langganan"]
        M2["langganan, pembayaran"]
        M3["film, genre, film_genre"]
        M4["view, function, procedure, trigger"]
    end

    subgraph MONGO["MongoDB — streaming_log (data log, volume besar, bersarang)"]
        direction TB
        D1["riwayat_tontonan<br/>sesi menonton + events[] + perangkat{}"]
        D2["ulasan_film<br/>rating, komentar, balasan[], disukai_oleh[]"]
        D3["log_aktivitas<br/>login, logout, cari, ganti_paket, perpanjang_langganan, tonton"]
    end

    APP -- "SELECT / CALL sp_perpanjang_langganan<br/>fn_sisa_hari, view (user: app_streaming)" --> MYSQL
    APP -- "find / aggregate / insert / update / delete<br/>(mongodb driver)" --> MONGO
    MONGO -. "user_id / film_id (referensi ke MySQL)" .-> MYSQL
```

Pola kerja query gabungan: aplikasi mengambil data dari satu database, mengumpulkan daftar ID,
lalu menanyakan database lain dengan `WHERE ... IN (...)` (MySQL) atau `$in` (MongoDB), kemudian
menggabungkan hasilnya di server Node.js dan mengirimkannya ke halaman web untuk ditampilkan sebagai tabel.
